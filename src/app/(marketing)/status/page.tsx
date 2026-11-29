import type { Metadata } from "next";
import { ReadingPage } from "@/components/site";
import { StatusChecks } from "./StatusChecks";

export const metadata: Metadata = {
  title: "Setup check",
  robots: { index: false },
};

/** For the owner after deploying: is everything the site needs connected? */
export default function StatusPage() {
  return (
    <ReadingPage title="Setup check">
      <p>For whoever runs this site. Each line is checked right now, on the live server.</p>
      <StatusChecks />
    </ReadingPage>
  );
}
