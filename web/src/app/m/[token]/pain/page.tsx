import { redirect } from "next/navigation";

// Old link: the pain check-in is now /checkin (SPEC 5.2).
export default async function Pain({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  redirect(`/m/${encodeURIComponent(token)}/checkin`);
}
