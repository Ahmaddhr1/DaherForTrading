
"use client";
import { useT } from "@/core/shared/i18n/LangProvider";

import React, { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { toast } from "@/core/shared/i18n/toast";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { FormSkeleton, ListSkeleton, PageHeaderSkeleton } from "@/components/ui/skeleton-patterns";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { LISTS_KEY } from "@/modules/ui/lists";
import { useHasPermission } from "@/core/platform/useHasPermission";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tag, Eye, Loader2, Trash2, Package, Edit } from "lucide-react";

const EditBrandPage = () => {
  const t = useT();
  const params = useParams();
  const name = decodeURIComponent(params.name);
  const [page, setPage] = useState(1);
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasPermission: canDelete } = useHasPermission("canDelete");
  const { hasPermission: canEditCategories } = useHasPermission("canEditCategories");

  const [formData, setFormData] = useState({
    name: "",
  });

  // Fetch brand data
  const { data: brand, isLoading, error } = useQuery({
    queryKey: ["brand", name, page],
    queryFn: async () => {
      const response = await axios.get("/api/modules/brands", { params: { name, page } });
      return response.data;
    },
    placeholderData: (previous) => previous,
  });

  // Prefill form when data is loaded
  useEffect(() => {
    if (brand) {
      setFormData({
        name: brand.name || "",
      });
    }
  }, [brand]);

  // Lists, the product pages and this page all show the brand's name.
  const refreshBrands = () => [["brands"], ["products"], LISTS_KEY].forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));

  // Update brand mutation
  const updateMutation = useMutation({
    mutationFn: async (updatedData) => {
      const response = await axios.put("/api/modules/brands", { name, newName: updatedData.name });
      return response.data;
    },
    onSuccess: (brand) => {
      toast.success("Brand Updated Successfully!", {
        description: t("{0} has been updated.", { 0: brand.name })
      });
      refreshBrands();
      if (brand.name !== name) router.replace(`/dashboard/brands/${encodeURIComponent(brand.name)}`);
    },
    onError: (error) => {
      toast.error("Update Failed", {
        description: error.response?.data?.error || "Failed to update brand"
      });
    },
  });

  // Delete brand mutation
  const deleteMutation = useMutation({
    mutationFn: async () => {
      await axios.delete("/api/modules/brands", { params: { name } });
    },
    onSuccess: () => {
      toast.success("Brand Deleted", {
        description: "Brand has been removed successfully."
      });
      refreshBrands();
      router.push("/dashboard/brands");
    },
    onError: (error) => {
      toast.error("Deletion Failed", {
        description: error.response?.data?.error || "Failed to delete brand"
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

    updateMutation.mutate(formData);
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const [deleteOpen, setDeleteOpen] = useState(false);

  const deleteMessage =
    (brand?.count || 0) > 0
      ? t("{0} product(s) use this brand. Deleting it removes only the brand - the products stay, without a brand. Are you sure?", { 0: brand.count })
      : t("Are you sure you want to delete this brand?");

  const handleDelete = () => setDeleteOpen(true);

  const confirmDelete = () => {
    deleteMutation.mutate(undefined, { onSuccess: () => setDeleteOpen(false) });
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-950 py-6">
        <div className="container mx-auto px-4">
          <PageHeaderSkeleton />
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-6">
              <Card className="shadow-sm border-gray-200 dark:border-gray-800">
                <CardContent className="pt-6">
                  <FormSkeleton fields={1} />
                </CardContent>
              </Card>
              <Card className="shadow-sm border-gray-200 dark:border-gray-800">
                <CardContent className="pt-6">
                  <ListSkeleton rows={3} rowHeight="h-12" />
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-950 py-6">
        <div className="container mx-auto px-4">
          <Card className="max-w-md mx-auto">
            <CardContent className="pt-6 text-center">
              <div className="text-red-500 bg-red-50 dark:bg-red-900/20 rounded-full p-3 w-12 h-12 mx-auto mb-4 flex items-center justify-center">
                <Tag className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-2">{t("Brand Not Found")}</h3>
              <p className="text-gray-600 dark:text-gray-400 mb-4">{t("Unable to load brand details.")}</p>
              <Link href="/dashboard/brands">
                <Button>{t("Back to Brands")}</Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const products = brand?.products || [];
  const productCount = brand?.count || 0;
  const totalPages = brand?.totalPages || 1;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 py-6">
      <div className="container mx-auto px-4">

        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-primary text-primary-foreground rounded-lg">
                <Edit className="h-6 w-6 text-primary-foreground" />
              </div>
              <div>
                <h1 className="text-xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100">{t("Edit Brand")}</h1>
                <p className="text-gray-600 dark:text-gray-400">{t("Update brand information and products")}</p>
              </div>
            </div>

            {canDelete && (
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleteMutation.isPending}
              className="flex items-center gap-2 shrink-0"
              aria-label={t("Delete Brand")}
            >
              {deleteMutation.isPending ? (
                <Loader2 className="animate-spin h-4 w-4" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">{t("Delete Brand")}</span>
            </Button>
            )}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Main Form */}
          <div className="lg:col-span-2">
            <Card className="shadow-sm border-gray-200 dark:border-gray-800">
              <CardHeader className="pb-4">
                <CardTitle className="text-xl flex items-center gap-2">
                  <Tag className="h-5 w-5" />
                  {t("Brand Information")}
                </CardTitle>
                <CardDescription>
                  {t("Update the details for this brand")}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-6">

                  {/* Brand Name */}
                  <div className="space-y-2">
                    <Label htmlFor="name" className="text-sm font-medium">
                      {t("Brand Name *")}
                    </Label>
                    <Input
                      id="name"
                      name="name"
                      placeholder={t("Enter brand name")}
                      value={formData.name}
                      onChange={handleInputChange}
                      className="focus:border-primary transition-colors"
                      disabled={!canEditCategories}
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
                      disabled={updateMutation.isPending || !canEditCategories}
                      className="flex-1"
                    >
                      {updateMutation.isPending ? (
                        <span className="flex items-center gap-2">
                          <Loader2 className="animate-spin h-4 w-4" />
                          {t("Updating...")}
                        </span>
                      ) : (
                        <span className="flex items-center gap-2">
                          <Edit className="h-4 w-4" />
                          {t("Update Brand")}
                        </span>
                      )}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            {/* Products Section */}
            <Card className="shadow-sm border-gray-200 dark:border-gray-800 mt-6">
              <CardHeader className="pb-4">
                <CardTitle className="text-xl flex items-center gap-2">
                  <Package className="h-5 w-5" />
                  {t("Products in this Brand")}
                  <span className="bg-primary/10 text-gray-800 dark:text-gray-200 text-sm px-2 py-1 rounded-full">
                    {productCount}
                  </span>
                </CardTitle>
                <CardDescription>
                  {productCount === 0
                    ? t("No products are currently assigned to this brand")
                    : t("Products that belong to \"{0}\"", {
                    0: formData.name
                  })
                  }
                </CardDescription>
              </CardHeader>
              <CardContent>
                {productCount === 0 ? (
                  <div className="text-center py-8 text-gray-500 dark:text-gray-400">
                    <Package className="h-12 w-12 text-gray-300 dark:text-gray-600 mx-auto mb-3" />
                    <p>{t("No products in this brand")}</p>
                    <Link href="/dashboard/products/add">
                      <Button variant="outline" className="mt-3">
                        {t("Add Products")}
                      </Button>
                    </Link>
                  </div>
                ) : (
                  <>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>{t("Product Name")}</TableHead>
                            <TableHead>{t("Category")}</TableHead>
                            <TableHead className="text-center">{t("Price")}</TableHead>
                            <TableHead className="text-center">{t("Stock")}</TableHead>
                            <TableHead className="text-end">{t("Actions")}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {products.map((product) => (
                            <TableRow key={product._id}>
                              <TableCell className="font-medium">
                                <div className="flex items-center gap-3">
                                  <Package className="h-5 w-5 text-gray-400 dark:text-gray-500" />
                                  {product.name}
                                </div>
                              </TableCell>
                              <TableCell>{product.category?.name || "—"}</TableCell>
                              <TableCell className="text-center font-medium">
                                ${(product.price || 0).toFixed(2)}
                              </TableCell>
                              <TableCell className="text-center">
                                <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs ${product.quantity > 10
                                  ? "bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-400"
                                  : product.quantity > 0
                                    ? "bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-400"
                                    : "bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-400"
                                  }`}>
                                  {product?.quantity} {t("in stock")}
                                </span>
                              </TableCell>
                              <TableCell className="text-end">
                                <Link href={`/dashboard/products/${product._id}`}>
                                  <Button variant="outline" size="sm">
                                    <Eye className="h-3 w-3 me-1" />
                                    {t("View")}
                                  </Button>
                                </Link>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    {totalPages > 1 && (
                      <div className="mt-4 flex items-center justify-center gap-4 text-sm">
                        <Button variant="outline" size="sm" onClick={() => setPage((n) => n - 1)} disabled={page === 1}>{t("Previous")}</Button>
                        <span className="text-gray-600 dark:text-gray-400">{t("Page {0} of {1}", { 0: page, 1: totalPages })}</span>
                        <Button variant="outline" size="sm" onClick={() => setPage((n) => n + 1)} disabled={page === totalPages}>{t("Next")}</Button>
                      </div>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={t("Delete brand?")}
        description={deleteMessage}
        onConfirm={confirmDelete}
        loading={deleteMutation.isPending}
      />
    </div>
  );
};

export default EditBrandPage;