import Customer from "@/core/customers/models/Customers";
import Payment from "@/core/payments/models/Payment";
import Order from "@/core/orders/models/Orders";

export const DEFAULT_OVERDUE_DAYS = 30;
const OPEN = ["pending", "partiallyPaid"];

// A customer's "reference date" for overdue purposes is the later of their most
// recent payment and their oldest order that isn't fully paid: someone who paid
// everything last year and bought again today isn't a year late. If neither
// exists (an opening balance never paid), it's the account's creation date.
function referenceDateStage(now) {
  return [
    {
      $addFields: {
        referenceDate: {
          $ifNull: [
            // $max skips whichever is missing
            { $max: [{ $arrayElemAt: ["$lastPayment.createdAt", 0] }, { $arrayElemAt: ["$oldestUnpaid.createdAt", 0] }] },
            "$createdAt",
          ],
        },
      },
    },
    {
      $addFields: {
        lastPaymentDate: { $arrayElemAt: ["$lastPayment.createdAt", 0] },
        daysSincePayment: {
          $floor: { $divide: [{ $subtract: [now, "$referenceDate"] }, 1000 * 60 * 60 * 24] },
        },
      },
    },
  ];
}

function lookupStages() {
  return [
    {
      $lookup: {
        from: Payment.collection.name,
        let: { customerId: "$_id" },
        pipeline: [
          // Cash given back to them isn't a payment from them.
          { $match: { $expr: { $eq: ["$customer", "$$customerId"] }, amount: { $gt: 0 } } },
          { $sort: { createdAt: -1 } },
          { $limit: 1 },
          { $project: { createdAt: 1 } },
        ],
        as: "lastPayment",
      },
    },
    {
      $lookup: {
        from: Order.collection.name,
        let: { customerId: "$_id" },
        pipeline: [
          { $match: { $expr: { $and: [{ $eq: ["$customer", "$$customerId"] }, { $in: ["$status", OPEN] }] } } },
          { $sort: { createdAt: 1 } },
          { $limit: 1 },
          { $project: { createdAt: 1 } },
        ],
        as: "oldestUnpaid",
      },
    },
  ];
}

// Paginated list of customers with debt who haven't paid in at least
// `minDays` days, sorted by amount owed (highest first).
export async function getOverdueCustomers({ minDays = DEFAULT_OVERDUE_DAYS, page = 1, limit = 20 }) {
  const skip = (page - 1) * limit;
  const now = new Date();

  const pipeline = [
    { $match: { debt: { $gt: 0 } } },
    ...lookupStages(),
    ...referenceDateStage(now),
    { $match: { daysSincePayment: { $gte: minDays } } },
    { $sort: { debt: -1 } },
    {
      $facet: {
        data: [
          { $skip: skip },
          { $limit: limit },
          { $project: { fullName: 1, phoneNumber: 1, debt: 1, lastPaymentDate: 1, daysSincePayment: 1, createdAt: 1 } },
        ],
        totalCount: [{ $count: "count" }],
      },
    },
  ];

  const [result] = await Customer.aggregate(pipeline);
  const customers = result?.data || [];
  const total = result?.totalCount?.[0]?.count || 0;

  return { customers, total, page, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

// Same reference-date/days-overdue computation for a single customer, used
// to show the overdue flag on their own detail page.
export async function getCustomerOverdueInfo(customerId) {
  const [lastPayment, oldestUnpaid] = await Promise.all([
    Payment.findOne({ customer: customerId, amount: { $gt: 0 } }).sort({ createdAt: -1 }).select("createdAt"),
    Order.findOne({ customer: customerId, status: { $in: OPEN } }).sort({ createdAt: 1 }).select("createdAt"),
  ]);
  const dates = [lastPayment?.createdAt, oldestUnpaid?.createdAt].filter(Boolean);
  return { lastPaymentDate: lastPayment?.createdAt || null, referenceDate: dates.length ? new Date(Math.max(...dates)) : null };
}
