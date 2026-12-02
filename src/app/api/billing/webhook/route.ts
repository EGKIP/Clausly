import { NextResponse } from "next/server";
import Stripe from "stripe";
import { AUDIT_ACTIONS } from "@/lib/audit/actions";
import { recordAuditEvent } from "@/lib/audit/log";
import { getStripe } from "@/lib/billing/stripe";
import { createServiceSupabaseClient } from "@/lib/supabase/service";

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("stripe-signature");
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!signature || !webhookSecret) {
    return NextResponse.json({ error: "Missing Stripe webhook signature configuration." }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch {
    return NextResponse.json({ error: "Invalid Stripe webhook signature." }, { status: 400 });
  }

  const supabase = createServiceSupabaseClient();

  let outcome: PlanUpdateOutcome = "skipped";

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const customerId = stripeCustomerId(session.customer);
    if (customerId) {
      outcome = await updatePlanForCustomer(supabase, customerId, "pro", AUDIT_ACTIONS.SUBSCRIPTION_UPGRADED);
    }
  }

  if (event.type === "customer.subscription.deleted") {
    const subscription = event.data.object as Stripe.Subscription;
    const customerId = stripeCustomerId(subscription.customer);
    if (customerId) {
      outcome = await updatePlanForCustomer(supabase, customerId, "free", AUDIT_ACTIONS.SUBSCRIPTION_CANCELLED);
    }
  }

  // A database failure must not be acknowledged: a non-2xx makes Stripe retry
  // the event, so a paid checkout is not silently left on the free plan.
  if (outcome === "retry") {
    return NextResponse.json({ error: "Could not apply subscription change." }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}

type PlanUpdateOutcome = "updated" | "skipped" | "retry";

async function updatePlanForCustomer(
  supabase: ReturnType<typeof createServiceSupabaseClient>,
  stripeCustomerId: string,
  plan: "free" | "pro",
  action: typeof AUDIT_ACTIONS.SUBSCRIPTION_UPGRADED | typeof AUDIT_ACTIONS.SUBSCRIPTION_CANCELLED
): Promise<PlanUpdateOutcome> {
  const { data, error } = await supabase
    .from("billing_customers")
    .select("user_id")
    .eq("stripe_customer_id", stripeCustomerId)
    .maybeSingle();

  if (error) {
    console.warn("Stripe webhook could not look up billing customer.", {
      stripeCustomerId,
      message: error.message,
    });
    return "retry";
  }

  if (!data) {
    // No mapping (e.g. the account was deleted). Retrying cannot help.
    console.warn("Stripe webhook could not find billing customer.", { stripeCustomerId });
    return "skipped";
  }

  const { error: updateError } = await supabase
    .from("users")
    .update({ subscription_tier: plan })
    .eq("id", data.user_id);

  if (updateError) {
    console.warn("Stripe webhook could not update subscription tier.", {
      userId: data.user_id,
      plan,
      message: updateError.message,
    });
    return "retry";
  }

  try {
    await recordAuditEvent(supabase, {
      userId: data.user_id,
      action,
      resourceType: "subscription",
      resourceId: data.user_id,
      metadata: {
        plan,
        stripeCustomerId,
      },
    });
  } catch {
    // Audit logging is best-effort; subscription updates remain the source of truth.
  }

  return "updated";
}

function stripeCustomerId(customer: string | Stripe.Customer | Stripe.DeletedCustomer | null): string | null {
  if (!customer) return null;
  return typeof customer === "string" ? customer : customer.id;
}
