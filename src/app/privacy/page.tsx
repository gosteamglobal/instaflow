import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy | GO STEAM DM",
  description:
    "How GO STEAM Tech Limited handles Instagram comments and messages in its GO STEAM DM app, and how to delete your data.",
};

const h2 = "text-lg font-semibold text-zinc-100 mt-8 mb-2";
const p = "text-zinc-300 leading-relaxed mb-3";

export default function PrivacyPage() {
  return (
    <main className="max-w-2xl mx-auto px-6 py-12">
      <h1 className="text-2xl font-bold mb-1">Privacy Policy: GO STEAM DM</h1>
      <p className="text-sm text-zinc-500 mb-8">Last updated: 15 December 2026</p>

      <p className={p}>
        GO STEAM DM is run by GO STEAM Tech Limited (RC 8446327), Port Harcourt,
        Rivers State, Nigeria. It answers people who comment a keyword on posts
        from our own Instagram account, @gosteamglobalkidsclub, by sending them the
        information they asked for in a direct message.
      </p>

      <h2 className={h2}>What we collect</h2>
      <ul className="list-disc pl-6 text-zinc-300 space-y-1 mb-3">
        <li>Your Instagram username and the ID Instagram gives our account for you</li>
        <li>The text of the comment you left on our post</li>
        <li>Whether you follow @gosteamglobalkidsclub (checked only when you ask for the reply)</li>
        <li>A record of the messages we sent you and when</li>
      </ul>

      <h2 className={h2}>How we use it</h2>
      <p className={p}>
        Only to reply to your comment, send you the message you requested, and
        avoid sending you the same message twice. We do not sell your data, share
        it with advertisers, or message you about anything you did not ask for.
        Messages are sent through Meta&apos;s official Instagram API.
      </p>

      <h2 className={h2}>Where it is stored and for how long</h2>
      <p className={p}>
        The data is kept in a secure database that only GO STEAM staff can
        access. We delete it automatically after 12 months, or sooner if you ask.
      </p>

      <h2 id="delete" className={h2}>How to delete your data</h2>
      <p className={p}>
        Send a DM to @gosteamglobalkidsclub on Instagram that says
        &ldquo;DELETE MY DATA&rdquo;, or email admin@gosteamtechltd.com.ng with
        your Instagram username. We will delete every record about you within 7
        days and confirm when it is done.
      </p>

      <h2 className={h2}>Contact</h2>
      <p className={p}>
        GO STEAM Tech Limited, Port Harcourt, Rivers State, Nigeria.
        <br />
        Email: admin@gosteamtechltd.com.ng
        <br />
        Phone / WhatsApp: +234 902 612 0177
        <br />
        Website: https://gosteamtechltd.com.ng
      </p>
    </main>
  );
}
