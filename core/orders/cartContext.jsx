"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { boxQty, round2 } from "@/core/products/pieces";

const CartContext = createContext(null);
const CART_KEY = "invento_cart";

// Global cart for the product-grid "Add to Cart" flow, so the cart survives
// navigating between dashboard pages and can be opened from the mobile
// bottom nav (see MobileBottomBar), not just from the Products page itself.
export function CartProvider({ children }) {
  const [cart, setCart] = useState([]); // { productId, name, price, quantity }
  const [open, setOpen] = useState(false);

  // Keep the cart in the browser so a page refresh doesn't empty it. It is
  // cleared when the order is created (the cart becomes empty) and on logout.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      if (Array.isArray(saved) && saved.length) setCart(saved);
    } catch {}
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch {}
  }, [cart, loaded]);

  const addToCart = (product) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.productId === product._id);
      if (existing) {
        return prev.map((item) =>
          item.productId === product._id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { productId: product._id, name: product.name, price: product.price, quantity: 1, unit: "box", piecesPerBox: Number(product.piecesPerBox) >= 2 ? Number(product.piecesPerBox) : null }];
    });
  };

  const updateQty = (productId, delta) => {
    setCart((prev) =>
      prev
        .map((item) => (item.productId === productId ? { ...item, quantity: item.quantity + delta } : item))
        .filter((item) => item.quantity > 0)
    );
  };

  // Switch a line between whole boxes and single pieces (products with pieces per box).
  const setUnit = (productId, unit) => {
    setCart((prev) => prev.map((item) => (item.productId === productId ? { ...item, unit, quantity: 1 } : item)));
  };

  const removeFromCart = (productId) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const clearCart = () => setCart([]);

  const itemCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        cart,
        addToCart,
        updateQty,
        removeFromCart,
        setUnit,
        cartTotal: round2(cart.reduce((sum, item) => sum + (item.unit === "piece" ? round2(boxQty(item) * item.price) : item.quantity * item.price), 0)),
        clearCart,
        itemCount,
        open,
        openCart: () => setOpen(true),
        closeCart: () => setOpen(false),
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within a CartProvider");
  return ctx;
}
