"use client";
import { t } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { FormSkeleton, PageHeaderSkeleton } from "@/components/ui/skeleton-patterns";
import {
  Loader2,
  Building2,
  Phone,
  MapPin,
  ShoppingBag,
  Plus,
  History,
  Lock,
  FileText,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { toast } from "@/core/shared/i18n/toast";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useHasPermission } from "@/core/platform/useHasPermission";

const EditCompanyPage = () => {
  const t = useT();
  const router = useRouter();
  const { id } = useParams();
  const queryClient = useQueryClient();
  const { hasPermission: canEditCompanies } = useHasPermission("canEditCompanies");
  const { hasPermission: canRecordPurchases } = useHasPermission("canRecordPurchases");

  const [form, setForm] = useState({
    name: "",
    phoneNumber: "",
    address: "",
    debt: "",
  });

  const { data, isLoading, isError } = useQuery({
    queryKey: ["company", id],
    queryFn: async () => {
      const res = await axios.get(`/api/companies/${id}`);
      return res.data;
    },
    enabled: !!id,
  });

  useEffect(() => {
    if (data) {
      setForm({
        name: data.name || "",
        phoneNumber: data.phoneNumber || "",
        address: data.address || "",
        debt: data.debt?.toString() || "0",
      });
    }
    if (isError) {
      toast.error("Failed to fetch company data.");
    }
  }, [data, isError]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const mutation = useMutation({
    mutationFn: async (updatedData) => {
      const res = await axios.put(`/api/companies/${id}`, updatedData);
      return res.data;
    },
    onSuccess: () => {
      toast.success("Company Updated Successfully!");
      queryClient.invalidateQueries(["company", id]);
      router.push(`/dashboard/companies/${id}`);
    },
    onError: (error) => {
      toast.error("Update Failed", {
        description: error.response?.data?.error || "Failed to update company.",
      });
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error("Validation Error", { description: "Company name is required." });
      return;
    }
    const { debt, ...editableFields } = form;
    mutation.mutate(editableFields);
  };

  const hasDebt = parseFloat(form.debt) > 0;
  const purchasesCount = data?.purchases?.length || 0;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50/30 dark:bg-gray-900/30 py-8">
        <div className="container mx-auto px-4">
          <PageHeaderSkeleton />
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <Card className="shadow-sm border-gray-200 dark:border-gray-800">
                <CardContent className="pt-6">
                  <FormSkeleton fields={4} />
                </CardContent>
              </Card>
            </div>
            <div className="lg:col-span-1">
              <Card className="shadow-sm border-gray-200 dark:border-gray-800">
                <CardContent className="pt-6 space-y-4">
                  <Skeleton className="h-5 w-32" />
                  <Skeleton className="h-20 w-full rounded-lg" />
                  <Skeleton className="h-20 w-full rounded-lg" />
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50/30 dark:bg-gray-900/30 py-8">
      <div className="container mx-auto px-4">
        <div className="mb-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 bg-primary text-primary-foreground rounded-lg shrink-0">
                <Building2 className="h-6 w-6 text-primary-foreground" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100 truncate">{data?.name || t("Company")}</h1>
                <p className="text-gray-600 dark:text-gray-400 text-sm sm:text-base truncate">{t("Supplier details and purchase history")}</p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <Link href={`/dashboard/companies/${id}/purchases`} className="flex-1 sm:flex-none">
                <Button variant="outline" className="flex items-center gap-2 w-full sm:w-auto justify-center">
                  <History className="h-4 w-4" />
                  <span className="hidden sm:inline">{t("Purchase History")}</span>
                  <Badge variant="secondary" className="ms-1">{purchasesCount}</Badge>
                </Button>
              </Link>
              {canRecordPurchases && (
                <Link href={`/dashboard/companies/${id}/addpurchase`} className="flex-1 sm:flex-none">
                  <Button className="flex items-center gap-2 w-full sm:w-auto justify-center">
                    <Plus className="h-4 w-4" />
                    <span className="hidden sm:inline">{t("New Purchase")}</span>
                  </Button>
                </Link>
              )}
              <Link href={`/dashboard/companies/${id}/statement`} className="flex-1 sm:flex-none">
                <Button variant="outline" className="flex items-center gap-2 w-full sm:w-auto justify-center">
                  <FileText className="h-4 w-4" />
                  <span className="hidden sm:inline">{t("Statement")}</span>
                </Button>
              </Link>
            </div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Card className="shadow-sm border-gray-200 dark:border-gray-800">
              <CardHeader className="pb-4">
                <CardTitle className="text-xl flex items-center gap-2">
                  <Building2 className="h-5 w-5" />
                  {t("Company Information")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-6">
                  <div className="space-y-2">
                    <Label htmlFor="name" className="text-sm font-medium flex items-center gap-2">
                      <Building2 className="h-4 w-4" />
                      {t("Company Name *")}
                    </Label>
                    <Input id="name" name="name" value={form.name} onChange={handleChange} disabled={!canEditCompanies} required />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="phoneNumber" className="text-sm font-medium flex items-center gap-2">
                      <Phone className="h-4 w-4" />
                      {t("Phone Number")}
                    </Label>
                    <Input id="phoneNumber" name="phoneNumber" value={form.phoneNumber} onChange={handleChange} disabled={!canEditCompanies} />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="address" className="text-sm font-medium flex items-center gap-2">
                      <MapPin className="h-4 w-4" />
                      {t("Address")}
                    </Label>
                    <Input id="address" name="address" value={form.address} onChange={handleChange} disabled={!canEditCompanies} />
                  </div>

                  <Separator />

                  <div className="space-y-2">
                    <Label htmlFor="debt" className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center gap-2">
                      {t("Amount We Owe ($)")}
                      <Lock className="h-3 w-3 text-gray-400 dark:text-gray-500" />
                    </Label>
                    <Input
                      id="debt"
                      name="debt"
                      value={form.debt}
                      disabled
                      readOnly
                      className="max-w-xs bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 cursor-not-allowed"
                    />
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {t(
                        "This is tracked automatically from unpaid purchases and can't be edited directly."
                      )}
                    </p>
                  </div>

                  <Separator />

                  <div className="flex gap-3 pt-2">
                    <Button type="button" variant="outline" onClick={() => router.back()} className="flex-1">
                      {t("Cancel")}
                    </Button>
                    <Button type="submit" disabled={mutation.isPending || !canEditCompanies} className="flex-1">
                      {mutation.isPending ? (
                        <span className="flex items-center gap-2">
                          <Loader2 className="animate-spin h-4 w-4" />
                          {t("Updating...")}
                        </span>
                      ) : (
                        t("Update Company")
                      )}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-1">
            <Card className="shadow-sm border-gray-200 dark:border-gray-800 sticky top-6">
              <CardHeader className="pb-4">
                <CardTitle className="text-lg">{t("Summary")}</CardTitle>
                <CardDescription>{t("Current standing with this supplier")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex justify-between items-center pt-2 border-t">
                  <span className="text-sm text-gray-600 dark:text-gray-400">{t("Total Purchases")}</span>
                  <Badge variant="outline" className="flex items-center gap-1">
                    <ShoppingBag className="h-3 w-3" />
                    {purchasesCount}
                  </Badge>
                </div>

                <div className="flex justify-between items-center p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-900/50">
                  <span className="text-sm font-medium text-amber-800 dark:text-amber-400">{t("We Owe")}</span>
                  <span className="text-lg font-bold text-amber-900 dark:text-amber-300">
                    ${(parseFloat(form.debt) || 0).toLocaleString()}
                  </span>
                </div>

                <Badge
                  variant={hasDebt ? "destructive" : "default"}
                  className="w-full justify-center text-sm px-3 py-1"
                >
                  {hasDebt ? t("Outstanding Balance") : t("Settled")}
                </Badge>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EditCompanyPage;
