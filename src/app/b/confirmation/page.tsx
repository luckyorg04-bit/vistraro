"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";
import {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
} from "@/lib/supabase-config";

const db = createBrowserClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

function BookingConfirmationContent() {
  const params = useSearchParams();
  const code = params.get("booking_code") || "";
  const [row, setRow] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!code) return;

    let live = true;

    const load = async () => {
      const { data, error } = await db.rpc(
        "get_public_business_booking_status",
        { p_booking_code: code },
      );

      if (!live) return;
      if (error) setError(error.message);
      else if (data?.length) setRow(data[0]);
    };

    void load();
    const timer = setInterval(() => void load(), 5000);

    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [code]);

  return (
    <main
      style={{
        fontFamily: "Arial",
        maxWidth: 560,
        margin: "10vh auto",
        padding: 28,
        textAlign: "center",
        color: "#142536",
        background: "#fff",
        borderRadius: 20,
      }}
    >
      <h1>Vistraro booking</h1>
      <h2>
        {row?.payment_status === "paid"
          ? "Payment confirmed"
          : "Payment submitted"}
      </h2>
      <p>
        {row?.business_name ||
          "Your booking is being confirmed by Cashfree."}
      </p>
      <strong>{code || "Booking reference unavailable"}</strong>
      {row && (
        <>
          <p>
            Booking status: <b>{row.booking_status}</b>
          </p>
          <p>
            Payment status: <b>{row.payment_status}</b>
          </p>
          {row.token_number && (
            <h1 style={{ fontSize: 56, color: "#087f8c" }}>
              TOKEN #{row.token_number}
            </h1>
          )}
          <p>{row.location_name}</p>
          <p>₹{(row.amount_paise / 100).toFixed(2)}</p>
        </>
      )}
      {error && <p style={{ color: "#b42318" }}>{error}</p>}
      <p style={{ color: "#64748b", fontSize: 12 }}>
        This page refreshes payment status automatically.
      </p>
    </main>
  );
}

export default function BookingConfirmation() {
  return (
    <Suspense
      fallback={
        <main
          style={{
            fontFamily: "Arial",
            maxWidth: 560,
            margin: "10vh auto",
            padding: 28,
            textAlign: "center",
            color: "#142536",
          }}
        >
          <h1>Loading booking confirmation…</h1>
        </main>
      }
    >
      <BookingConfirmationContent />
    </Suspense>
  );
}
