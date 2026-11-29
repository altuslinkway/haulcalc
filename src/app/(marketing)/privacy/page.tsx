import type { Metadata } from "next";
import Link from "next/link";
import { ContactLine, ReadingPage, ReadingSection } from "@/components/site";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What HaulCalc keeps on your phone, what it sends to be sized up, and what it never collects.",
};

// Written to match what the code does. If the app starts storing or sending
// anything new, update this page in the same change.

export default function PrivacyPage() {
  return (
    <ReadingPage title="Privacy" updated="November 29, 2026">
      <p>
        The short version: your rates, your jobs and your customers&apos; names and numbers stay on your phone. Photos are sent out
        to be sized up and aren&apos;t kept. There are no ads and no tracking, and nothing here is sold.
      </p>

      <ReadingSection title="What stays on your phone">
        <p>
          Everything you enter in My rates and everything under Jobs is saved in your phone&apos;s browser and nowhere else. That
          includes customer names, phone numbers, prices, the quotes you sent and what you were paid. We never receive it and can&apos;t see it.
        </p>
        <p>
          That also means it&apos;s yours to look after. Clearing your browser&apos;s data, or switching phones, removes it. My
          rates has a backup you can save and restore.
        </p>
      </ReadingSection>

      <ReadingSection title="What gets sent when you price from photos">
        <ul>
          <li>The photos you add, shrunk on your phone first.</li>
          <li>Anything you type under &quot;What they said&quot;.</li>
          <li>
            Your short notes on why you priced recent jobs differently (&quot;heavier than it looks&quot;), with the two prices,
            so the estimate can take them into account.
          </li>
          <li>Your trailer size, the names of your flat-rate items and your list of items you won&apos;t take.</li>
        </ul>
        <p>
          These go to our server and on to Anthropic, the company whose AI model reads the photos, only to produce the estimate.
          We don&apos;t save the photos or the notes once the estimate comes back. Anthropic handles them under its own terms; see{" "}
          <a href="https://www.anthropic.com/legal/privacy" rel="noreferrer">
            Anthropic&apos;s privacy policy
          </a>
          . The same applies to a rate card photo you import.
        </p>
        <p>
          Customer names and phone numbers are not sent. Try not to include faces, addresses or paperwork in photos, since
          whatever is in the picture is what gets read.
        </p>
        <p>Quick quotes never leave your phone.</p>
      </ReadingSection>

      <ReadingSection title="What we keep to make estimates better">
        <p>
          If sharing is switched on (My rates, More settings), sending a quote also sends a small record: the kinds of items, their
          sizes and weights, any sizes you corrected, and later whether the job ran bigger or smaller than quoted. It carries a
          random ID for your phone so each owner counts once.
        </p>
        <p>
          It never includes photos, descriptions, names, phone numbers, addresses or prices. You can switch sharing off at any
          time.
        </p>
      </ReadingSection>

      <ReadingSection title="Daily limits">
        <p>
          Photo quotes cost us money to run, so each phone and each internet address gets a daily allowance. To count it we keep a
          scrambled form of your IP address and your phone&apos;s random ID alongside a number, never the raw values, and delete
          them after two days.
        </p>
      </ReadingSection>

      <ReadingSection title="Who else is involved">
        <ul>
          <li>Anthropic reads the photos, as described above.</li>
          <li>Our hosting company runs the site and keeps ordinary server logs, which include IP addresses.</li>
          <li>Our database provider stores the anonymous records and the daily counts.</li>
        </ul>
        <p>We don&apos;t use advertising or analytics trackers, and we don&apos;t sell or rent information to anyone.</p>
      </ReadingSection>

      <ReadingSection title="Your choices">
        <ul>
          <li>Delete a job from Jobs, or reset everything from My rates, whenever you like.</li>
          <li>Switch off sharing in My rates, More settings.</li>
          <li>Ask us to remove the records sent from your phone.</li>
        </ul>
        <ContactLine lead="To ask a question or have your records removed, write to" />
      </ReadingSection>

      <ReadingSection title="Children">
        <p>HaulCalc is a tool for people running a hauling business. It isn&apos;t meant for children under 16.</p>
      </ReadingSection>

      <ReadingSection title="Changes">
        <p>
          If what the app collects changes, this page changes with it and the date at the top is updated. See also the{" "}
          <Link href="/terms">terms</Link>.
        </p>
      </ReadingSection>
    </ReadingPage>
  );
}
