import { CheckoutStatus } from "./status";
export default async function CheckoutSuccessPage({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const { session_id } = await searchParams;
  return <CheckoutStatus sessionId={session_id || ""}/>;
}
