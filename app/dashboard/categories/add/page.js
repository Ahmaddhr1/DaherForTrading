
"use client";
import { t } from "@/core/shared/i18n";
import { useT } from "@/core/shared/i18n/LangProvider";

import React, { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import axios from "axios";
import { toast } from "@/core/shared/i18n/toast";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { FolderPlus, Loader2, Tag } from "lucide-react";

export default function AddCategoryPage() {
  const t = useT();
  const router = useRouter();
  const [formData, setFormData] = useState({
    name: "",
    description: ""
  });

  // Create category mutation
  const mutation = useMutation({
    mutationFn: async (categoryData) => {
      const response = await axios.post("/api/categories", categoryData);
      return response.data;
    },
    onSuccess: () => {
      toast.success("Category Created Successfully!", {
        description: `${formData.name} has been added to your categories.`
      });
      router.push("/dashboard/categories");
    },
    onError: (error) => {
      toast.error("Category Creation Failed", {
        description: error.response?.data?.error || "Error creating category"
      });
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    
    if (!formData.name.trim()) {
      toast.error("Validation Error", {
        description: "Category name is required."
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
              <FolderPlus className="h-6 w-6 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100">{t("Add New Category")}</h1>
              <p className="text-gray-600 dark:text-gray-400">{t("Create a new category to organize your products")}</p>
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
                  {t("Category Information")}
                </CardTitle>
                <CardDescription>
                  {t("Enter the details for your new category")}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-6">
                  
                  {/* Category Name */}
                  <div className="space-y-2">
                    <Label htmlFor="name" className="text-sm font-medium flex items-center gap-2">
                      <Tag className="h-4 w-4" />
                      {t("Category Name *")}
                    </Label>
                    <Input
                      id="name"
                      name="name"
                      placeholder={t("e.g., Electronics, Clothing, Food")}
                      value={formData.name}
                      onChange={handleInputChange}
                      className="focus:border-blue-500 transition-colors"
                      required
                    />
                  </div>

                  {/* Submit Buttons */}
                  <div className="flex gap-3 pt-4">
                    <Link href="/dashboard/categories" className="flex-1">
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
                          {t("Creating Category...")}
                        </span>
                      ) : (
                        <span className="flex items-center gap-2">
                          <FolderPlus className="h-4 w-4" />
                          {t("Create Category")}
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
            {t("Need to manage existing categories?")}{" "}
            <Link href="/dashboard/categories" className="text-blue-600 hover:text-blue-700 underline">
              {t("View all categories")}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}