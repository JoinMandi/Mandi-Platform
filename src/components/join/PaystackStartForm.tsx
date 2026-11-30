"use client";

import { useFormState, useFormStatus } from "react-dom";
import { startPaystackSubscription, type StartPaymentState } from "@/server/actions/payment";

/**
 * Stage 3a: one button that asks the server to start a Paystack test
 * subscription; the server sends her on to Paystack's hosted page. There are
 * no card fields here on purpose. Presentation only: the action decides.
 */
const MESSAGES: Record<NonNullable<StartPaymentState["error"]>, string> = {
  off: "Payment is not switched on yet. You will not be charged.",
  visitor: "We couldn't find your place in the pilot. Please start again from the beginning.",
  failed: "We couldn't reach Paystack just now. Please try again in a moment.",
};

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="block w-full text-center mt-5 rounded-full bg-terra text-cream px-6 py-3 text-sm font-semibold disabled:opacity-60"
    >
      {pending ? "One moment…" : "Pay with card on Paystack"}
    </button>
  );
}

export default function PaystackStartForm() {
  const [state, action] = useFormState(startPaystackSubscription, {});
  return (
    <form action={action}>
      <p className="text-brown/70 text-sm mt-5">
        This is a test. You&rsquo;ll go to Paystack&rsquo;s secure page to pay by card, then come
        back here. No real money moves.
      </p>
      {state.error && (
        <p role="alert" className="text-terra text-sm mt-3">
          {MESSAGES[state.error]}
        </p>
      )}
      <Submit />
    </form>
  );
}
