import type { Metadata } from "next";
import Link from "next/link";
import { ContactLine, ReadingPage, ReadingSection } from "@/components/site";

export const metadata: Metadata = {
  title: "Terms",
  description: "The plain-language terms for using HaulCalc.",
};

export default function TermsPage() {
  return (
    <ReadingPage title="Terms" updated="November 29, 2026">
      <p>
        HaulCalc is a free calculator that helps junk haulers work out and send a price. By using it you agree to these terms.
        They&apos;re short on purpose.
      </p>

      <ReadingSection title="It gives estimates, and you set the price">
        <p>
          HaulCalc sizes up a job from photos using AI and prices it from the rates you enter. The AI can be wrong: it can miss
          things, misjudge size or weight, and it can&apos;t see what isn&apos;t in the picture.
        </p>
        <p>
          Every quote you send is yours. Check it before you send it, and confirm the price on site before you start work. You are
          responsible for the prices you quote, the work you do, any sales tax you owe and following the laws and disposal rules
          where you operate.
        </p>
      </ReadingSection>

      <ReadingSection title="Your information">
        <p>
          Your rates and jobs are stored on your phone, so keeping a backup is up to you. How photos and other information are
          handled is set out on the <Link href="/privacy">privacy page</Link>. Only add photos and customer details you have the
          right to use.
        </p>
      </ReadingSection>

      <ReadingSection title="Fair use">
        <ul>
          <li>Photo quotes have daily limits. Don&apos;t try to get around them.</li>
          <li>Don&apos;t use HaulCalc to break the law, or upload anything unlawful or that isn&apos;t yours to share.</li>
          <li>Don&apos;t attack the service, overload it or pull data out of it with automated tools.</li>
        </ul>
        <p>We may limit or block use that breaks these rules.</p>
      </ReadingSection>

      <ReadingSection title="No guarantees">
        <p>
          HaulCalc is provided as it is. We don&apos;t promise that it will always be available, that estimates will be accurate,
          or that it will suit your business. Features, limits and whether it stays free can change.
        </p>
        <p>
          To the extent the law allows, we aren&apos;t liable for lost profit, underquoted jobs, lost data or other losses that come
          from using it or from not being able to use it.
        </p>
      </ReadingSection>

      <ReadingSection title="Changes and contact">
        <p>If these terms change, the date at the top changes too. Carrying on using HaulCalc means you accept the new terms.</p>
        <ContactLine lead="Questions go to" />
      </ReadingSection>
    </ReadingPage>
  );
}
