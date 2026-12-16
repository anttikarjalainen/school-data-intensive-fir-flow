import { redirect } from "next/navigation";

/** The proxy normally redirects "/" already; this is the fallback. */
export default function Home() {
  redirect("/monitoring");
}
