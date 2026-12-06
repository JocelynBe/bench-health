"use client";

// Shared pieces for the member portal. Users are 55+ and often not tech-savvy:
// text at least 16px (body 18px), tap targets at least 56px, AA contrast or better, one main action per screen.
// Shape hierarchy: actions are pills, cards 28px, rows inside cards 20px, icon chips and days are circles.

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, CaretRight, Phone, type Icon } from "@phosphor-icons/react";

export const focus = "focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-(--p-focus)";

export function PrimaryButton(props: {
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  icon?: Icon;
  children: ReactNode;
}) {
  const Ico = props.icon;
  const cls = `press ${focus} inline-flex min-h-[64px] w-full items-center justify-center gap-3 rounded-full bg-(--p-primary) px-9 text-[19px] font-semibold leading-tight text-(--p-on-primary) shadow-(--p-shadow-sm) hover:bg-(--p-primary-hover) disabled:bg-(--p-line) disabled:text-(--p-muted) disabled:shadow-none sm:w-auto`;
  const inner = (
    <>
      {Ico && <Ico size={26} weight="fill" aria-hidden className="shrink-0" />}
      <span>{props.children}</span>
    </>
  );
  if (props.href)
    return (
      <Link href={props.href} className={cls}>
        {inner}
      </Link>
    );
  return (
    <button type="button" onClick={props.onClick} disabled={props.disabled} className={cls}>
      {inner}
    </button>
  );
}

/** A full-width row inside a card: round icon chip, label, optional hint, chevron. */
export function Row(props: { href?: string; onClick?: () => void; disabled?: boolean; icon: Icon; label: ReactNode; hint?: ReactNode; tone?: "lav" | "sun" }) {
  const Ico = props.icon;
  const chip = props.tone === "sun" ? "bg-(--p-band-soft)" : "bg-(--p-lav-soft)";
  const cls = `press ${focus} group flex min-h-[80px] w-full items-center gap-4 rounded-[20px] px-4 py-3 text-left hover:bg-(--p-sunk) disabled:opacity-50`;
  const inner = (
    <>
      <span className={`flex size-12 shrink-0 items-center justify-center rounded-full ${chip} text-(--p-ink)`}>
        <Ico size={24} weight="duotone" aria-hidden />
      </span>
      <span className="flex-1">
        <span className="block text-[18px] font-semibold leading-tight">{props.label}</span>
        {props.hint && <span className="mt-0.5 block text-[16px] leading-snug text-(--p-muted)">{props.hint}</span>}
      </span>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full text-(--p-muted) group-hover:bg-(--p-surface) group-hover:text-(--p-ink) group-hover:shadow-(--p-shadow-sm)">
        <CaretRight size={20} weight="bold" aria-hidden />
      </span>
    </>
  );
  if (props.href)
    return (
      <Link href={props.href} className={cls}>
        {inner}
      </Link>
    );
  return (
    <button type="button" onClick={props.onClick} disabled={props.disabled} className={cls}>
      {inner}
    </button>
  );
}

export function SecondaryButton(props: { href?: string; onClick?: () => void; children: ReactNode }) {
  const cls = `press ${focus} inline-flex min-h-[60px] w-full items-center justify-center rounded-full bg-(--p-surface) px-8 text-[18px] font-semibold shadow-(--p-shadow-sm) hover:bg-(--p-sunk) sm:w-auto`;
  if (props.href)
    return (
      <Link href={props.href} className={cls}>
        {props.children}
      </Link>
    );
  return (
    <button type="button" onClick={props.onClick} className={cls}>
      {props.children}
    </button>
  );
}

/** Round white back button with its label beside it, so it is never an unlabeled icon. */
export function BackLink({ href, label = "Home" }: { href: string; label?: string }) {
  return (
    <Link href={href} className={`${focus} group inline-flex min-h-14 items-center gap-3 self-start rounded-full pr-3 text-[17px] font-semibold text-(--p-muted) hover:text-(--p-ink)`}>
      <span className="press flex size-12 items-center justify-center rounded-full bg-(--p-surface) text-(--p-ink) shadow-(--p-shadow-sm)">
        <ArrowLeft size={22} weight="bold" aria-hidden />
      </span>
      {label}
    </Link>
  );
}

/** Placeholder in the shape of the home page: heading, main card, side column. */
export function Loading() {
  const bar = "rounded-[28px] bg-(--p-surface)/70 motion-safe:animate-pulse";
  return (
    <div className="pt-8" aria-busy="true" aria-label="Loading">
      <div className={`${bar} h-5 w-48`} />
      <div className={`${bar} mt-3 h-12 w-80 max-w-full`} />
      <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className={`${bar} h-80`} />
        <div className={`${bar} h-80`} />
      </div>
    </div>
  );
}

export function Problem({ badLink, onRetry }: { badLink?: boolean; onRetry?: () => void }) {
  return (
    <div className="flex max-w-2xl flex-col items-start gap-5 pt-16">
      <h1 className="text-[40px] leading-[1.1]">{badLink ? "This link isn't working." : "The page didn't load."}</h1>
      <p className="text-[18px] text-(--p-muted)">
        {badLink ? "Use the newest link from your text messages, or call your doctor's office." : "Check your internet connection, then try again."}
      </p>
      {onRetry && !badLink && <SecondaryButton onClick={onRetry}>Try again</SecondaryButton>}
    </div>
  );
}

export function EmergencyNote() {
  return (
    <a
      href="tel:911"
      className={`press ${focus} card flex min-h-[72px] items-center gap-4 !rounded-[20px] px-5 py-3 text-[17px] leading-snug sm:max-w-xl`}
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-(--p-alert) text-white">
        <Phone size={22} weight="fill" aria-hidden />
      </span>
      <span>
        If this is an emergency, <strong className="text-(--p-alert) underline underline-offset-4">call 911</strong>.
      </span>
    </a>
  );
}
