import {
  ArrowDownToLine,
  ArrowRight,
  Check,
  PackageOpen,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { computeFeeLamports } from "./instructions";
import { formatBpsPercent, formatSolWithUnit } from "@/lib/format";

const EXAMPLE_ACCOUNT_COUNT = 10;
const EXAMPLE_RENT_PER_ACCOUNT = 2_039_280n;
const EXAMPLE_GROSS = BigInt(EXAMPLE_ACCOUNT_COUNT) * EXAMPLE_RENT_PER_ACCOUNT;

function HeroVisual({ feeBps }: { feeBps: number }) {
  const fee = computeFeeLamports(EXAMPLE_GROSS, feeBps);
  const net = EXAMPLE_GROSS - fee;
  const feePercent = formatBpsPercent(feeBps);

  return (
    <div
      className="hero-visual"
      role="img"
      aria-label={`Example: ${EXAMPLE_ACCOUNT_COUNT} empty token accounts hold ${formatSolWithUnit(EXAMPLE_GROSS, 6)} in rent. After a ${feePercent} fee, you receive ${formatSolWithUnit(net, 6)}.`}
    >
      <div className="hero-orbit orbit-one" aria-hidden="true" />
      <div className="hero-orbit orbit-two" aria-hidden="true" />
      <div className="hero-glow" aria-hidden="true" />

      <div className="example-card" aria-hidden="true">
        <div className="example-card-top">
          <span className="example-tag">
            Example · {EXAMPLE_ACCOUNT_COUNT} empty accounts
          </span>
          <span className="example-coin">◎</span>
        </div>

        <p className="example-label">Rent locked in token accounts</p>
        <p className="example-gross">{formatSolWithUnit(EXAMPLE_GROSS, 6)}</p>

        <div className="example-arrow">
          <ArrowDownToLine size={17} />
        </div>

        <div className="example-result">
          <div>
            <p className="example-result-label">
              You receive after {feePercent} fee
            </p>
            <p className="example-result-value">
              {formatSolWithUnit(net, 6)}
            </p>
          </div>
          <span className="example-check">
            <Check size={18} strokeWidth={2.6} />
          </span>
        </div>
      </div>

      <div className="floating-chip chip-one" aria-hidden="true">
        <ShieldCheck size={15} />
        Signed inside Alien
      </div>
      <div className="floating-chip chip-two" aria-hidden="true">
        <PackageOpen size={15} />
        0.002039 SOL per empty account
      </div>
    </div>
  );
}

export function HeroSection({ feeBps }: { feeBps: number }) {
  const keepPercent = formatBpsPercent(10_000 - feeBps);

  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-copy">
        <span className="eyebrow-pill">
          <Sparkles size={14} aria-hidden="true" />
          Solana rent cleanup
        </span>
        <h1 id="hero-title" className="hero-title">
          Turn dormant token accounts into{" "}
          <span className="text-gradient">usable SOL.</span>
        </h1>
        <p className="hero-lede">
          Close empty token accounts, sweep excess rent, and unwrap wSOL in a
          few taps. You keep {keepPercent} — the fee only applies when a batch
          succeeds.
        </p>

        <ul className="hero-points" aria-label="Highlights">
          <li>
            <Check size={15} aria-hidden="true" />
            SPL Token + Token-2022
          </li>
          <li>
            <Check size={15} aria-hidden="true" />
            Fee only on success
          </li>
          <li>
            <Check size={15} aria-hidden="true" />
            No seed phrase access
          </li>
        </ul>
      </div>

      <HeroVisual feeBps={feeBps} />
    </section>
  );
}

const STEPS = [
  {
    number: "01",
    Icon: Wallet,
    title: "Connect in Alien",
    text: "We read the token accounts owned by your connected wallet. Scanning is read-only and needs no signature.",
  },
  {
    number: "02",
    Icon: PackageOpen,
    title: "Choose what to clean",
    text: "Close empty accounts, withdraw extra lamports from active ones, and opt in to unwrap wrapped SOL.",
  },
  {
    number: "03",
    Icon: ShieldCheck,
    title: "Sign each batch",
    text: "Every transaction is simulated first. You approve it in Alien, and the success fee is included in the same batch.",
  },
];

export function HowItWorks() {
  return (
    <section className="how-section" aria-labelledby="how-title">
      <div className="how-heading">
        <p className="section-kicker">How it works</p>
        <h2 id="how-title" className="section-title">
          Three steps. No seed phrase.
        </h2>
        <p className="section-lede">
          Reclaim SOL only builds transactions for the wallet you connect. Alien
          handles the signing, so your keys never leave the wallet.
        </p>
      </div>

      <ol className="how-grid">
        {STEPS.map(({ number, Icon, title, text }) => (
          <li className="how-card" key={number}>
            <div className="how-card-top">
              <span className="how-icon" aria-hidden="true">
                <Icon size={21} strokeWidth={2} />
              </span>
              <span className="how-number" aria-hidden="true">
                {number}
              </span>
            </div>
            <h3 className="how-title">{title}</h3>
            <p className="how-text">{text}</p>
          </li>
        ))}
      </ol>

      <div className="how-note">
        <ArrowRight size={16} aria-hidden="true" />
        <p>
          Reclaim SOL never moves tokens from accounts that still hold a
          balance. Withdraw only takes SOL above the account&apos;s rent
          reserve.
        </p>
      </div>
    </section>
  );
}

export function SiteFooter({ feeBps }: { feeBps: number }) {
  const feePercent = formatBpsPercent(feeBps);

  return (
    <footer className="site-footer">
      <div className="footer-brand">
        <span className="footer-mark" aria-hidden="true">
          ◎
        </span>
        <span>Reclaim SOL</span>
      </div>
      <p className="footer-text">
        Built for Alien on Solana mainnet. App fee: {feePercent}, collected only
        when a batch lands. Network fees are paid to Solana from your wallet.
      </p>
    </footer>
  );
}
