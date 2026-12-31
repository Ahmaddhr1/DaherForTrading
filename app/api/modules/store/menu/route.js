import { NextResponse } from "next/server";
import { connectToDB } from "@/core/platform/connectDb";
import { respondError } from "@/core/shared/serviceError";
import { requireModule } from "@/modules/server";
import { menuOptions } from "@/modules/store/service";

// GET -> { auto, departments, rooms, categories }: the links each kind of
// menu would have, for Settings -> Website -> Menu.
export async function GET() {
  const off = requireModule("store");
  if (off) return off;
  await connectToDB();
  try {
    return NextResponse.json(await menuOptions());
  } catch (e) {
    return respondError(e, { error: "Couldn't load your menu links" });
  }
}
