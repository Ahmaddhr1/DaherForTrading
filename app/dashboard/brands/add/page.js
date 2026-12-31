
"use client";
import { useT } from "@/core/shared/i18n/LangProvider";

import React, { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { toast } from "@/core/shared/i18n/toast";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LISTS_KEY } from "@/modules/ui/lists";
import { Label } from "@/components/ui/label";
import { Loader2, Plus, Tag } from "lucide-react";

export default function AddBrandPage() {
  const t = useT();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState({
    name: "",
  });

  // Create brand mutation
  const mutation = useMutation({
    mutationFn: async (brandData) => {
      const response = await axios.post("/api/modules/brands", brandData);
      return response.data;
    },
    onSuccess: () => {
      toast.success("Brand Created Successfully!", {
        description: t("{0} has been added to your brands.", { 0: formData.name })
      });
      queryClient.invalidateQueries({ queryKey: ["brands"] });
      queryClient.invalidateQueries({ queryKey: LISTS_KEY });
      router.push("/dashboard/brands");
    },
    onError: (error) => {
      toast.error("Brand Creation Failed", {
        description: error.response?.data?.error || "Error creating brand"
      });
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    
    if (!formData.name.trim()) {
      toast.error("Validation Error", {
        description: "Brand name is required."
      });
      return;
    }

    mutation.mutate(formData);
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 py-6">
      <div className="container mx-auto px-4">
        
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 bg-primary text-primary-foreground rounded-lg">
              <Plus className="h-6 w-6 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100">{t("Add New Brand")}</h1>
              <p className="text-gray-600 dark:text-gray-400">{t("Then choose it on your products")}</p>
            </div>
          </div>
        </div>

        <div className="w-full">
          {/* Main Form */}
          <div className="lg:col-span-2">
            <Card className="shadow-sm border-gray-200 dark:border-gray-800">
              <CardHeader className="pb-4">
                <CardTitle className="text-xl flex items-center gap-2">
                  <Tag className="h-5 w-5" />
                  {t("Brand Information")}
                </CardTitle>
                <CardDescription>
                  {t("Enter the details for your new brand")}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-6">
                  
                  {/* Brand Name */}
                  <div className="space-y-2">
                    <Label htmlFor="name" className="text-sm font-medium flex items-center gap-2">
                      <Tag className="h-4 w-4" />
                      {t("Brand Name *")}
                    </Label>
                    <Input
                      id="name"
                      name="name"
                      placeholder={t("e.g., Samsung, Zara, Bosch")}
                      value={formData.name}
                      onChange={handleInputChange}
                      className="focus:border-primary transition-colors"
                      required
                    />
                  </div>

                  {/* Submit Buttons */}
                  <div className="flex gap-3 pt-4">
                    <Link href="/dashboard/brands" className="flex-1">
                      <Button type="button" variant="outline" className="w-full">
                        {t("Cancel")}
                      </Button>
                    </Link>
                    <Button
                      type="submit"
                      disabled={mutation.isPending}
                      className="flex-1"
                    >
                      {mutation.isPending ? (
                        <span className="flex items-center gap-2">
                          <Loader2 className="animate-spin h-4 w-4" />
                          {t("Creating Brand...")}
                        </span>
                      ) : (
                        <span className="flex items-center gap-2">
                          <Plus className="h-4 w-4" />
                          {t("Create Brand")}
                        </span>
                      )}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="mt-8 text-center">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t("Need to manage existing brands?")}{" "}
            <Link href="/dashboard/brands" className="text-primary hover:text-primary/80 underline">
              {t("View all brands")}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}