/**
 * /admin/funnel: the weekly funnel (TP70) and H1 (TP70b, Gate 1), from board
 * 12. Presentation only: the figures arrive already counted, with anything
 * from fewer than 5 women already hidden (src/lib/domain/funnel.ts).
 */
import Link from "next/link";
import {
  COMPLETED_TARGET_HIGH,
  COMPLETED_TARGET_LOW,
  countText,
  FEWER_THAN_5,
  formatCount,
  shareText,
  shortDate,
  type BarDatum,
  type H1Table,
  type WeeklyFunnel,
} from "@/lib/domain/funnel";
import {
  BarRow,
  Body,
  BoardTable,
  KpiTile,
  SectionLabel,
  Small,
  Tag,
  Td,
  Th,
  Window,
  secondLinkClass,
} from "@/components/admin/board";

function Bars({ items }: { items: BarDatum[] }) {
  return (
    <div className="flex flex-col gap-[8px]">
      {items.map((b) => (
        <BarRow key={b.label} label={b.label} fill={b.fill} value={countText(b.value)} />
      ))}
    </div>
  );
}

function WeekPicker({ funnel }: { funnel: WeeklyFunnel }) {
  return (
    <nav aria-label="Week" className="flex gap-[6px]">
      <Link href={`/admin/funnel?week=${funnel.previous}`} className={secondLinkClass} aria-label="Previous week">
        ‹ Previous
      </Link>
      {funnel.next ? (
        <Link href={`/admin/funnel?week=${funnel.next}`} className={secondLinkClass} aria-label="Next week">
          Next ›
        </Link>
      ) : (
        <span className={`${secondLinkClass} cursor-not-allowed opacity-50`} aria-disabled="true">
          Next ›
        </span>
      )}
    </nav>
  );
}

function Progress({ funnel }: { funnel: WeeklyFunnel }) {
  const low = (COMPLETED_TARGET_LOW / COMPLETED_TARGET_HIGH) * 100;
  const n = funnel.progress.completed;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <SectionLabel>Completed questionnaires, towards 800 to 1,000</SectionLabel>
        <p className="text-[12px] text-[#5A4236]">
          <strong className="text-[#2C1810]">{n === null ? FEWER_THAN_5 : formatCount(n)}</strong> so far
        </p>
      </div>
      <div
        className="relative mt-[8px] h-[16px] rounded-full bg-[#FBE3CC]"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={COMPLETED_TARGET_HIGH}
        aria-valuenow={n ?? 0}
        aria-label="Completed questionnaires"
      >
        <div
          className="h-full rounded-full bg-[linear-gradient(90deg,#FFC94F,#F47B4C)]"
          style={{ width: `${funnel.progress.fill * 100}%` }}
        />
        <div className="absolute -bottom-[3px] -top-[3px] w-[2px] bg-[#673C33]" style={{ left: `${low}%` }} aria-hidden="true" />
      </div>
      <div className="relative mt-[4px] h-[18px] text-[12px] leading-[1.5] text-[#5A4236]" aria-hidden="true">
        <span className="absolute left-0">0</span>
        <span className="absolute -translate-x-1/2" style={{ left: `${low}%` }}>
          800
        </span>
        <span className="absolute right-0">1,000</span>
      </div>
    </div>
  );
}

export function FunnelWindow({ funnel }: { funnel: WeeklyFunnel }) {
  const k = funnel.kpis;
  return (
    <Window
      labelledBy="funnel-title"
      title={`Weekly funnel · ${funnel.title}`}
      titleExtra={<WeekPicker funnel={funnel} />}
      summary="Every Monday to Evelien and Busi"
    >
      <Progress funnel={funnel} />

      <div className="grid grid-cols-2 gap-[10px] sm:grid-cols-3 lg:grid-cols-6">
        <KpiTile label="Started" value={countText(k.started)} />
        <KpiTile label="Completed" value={countText(k.completed)} />
        <KpiTile label="Downloaded (email)" value={countText(k.downloaded)} />
        <KpiTile label="Saw paywall" value={countText(k.sawPaywall)} />
        <KpiTile label="Paid" value={countText(k.paid)} />
        <KpiTile label="Matched in 48h" value={shareText(k.matchedIn48h, 0)} />
      </div>

      <div className="grid gap-[30px] lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-[10px]">
          <SectionLabel as="h3">Completed, by source</SectionLabel>
          <Bars items={funnel.bySource} />
        </div>

        <div className="flex min-w-0 flex-col gap-[10px]">
          <SectionLabel as="h3">Completed, by language</SectionLabel>
          <Bars items={funnel.byLanguage} />
          <SectionLabel as="h3">Saw paywall, by price group</SectionLabel>
          <Bars items={funnel.paywallByGroup} />
          <Small>The two should stay roughly even; if not, check the random split.</Small>
        </div>

        <div className="flex min-w-0 flex-col gap-[10px]">
          <SectionLabel as="h3">What mattered most, by price group</SectionLabel>
          <BoardTable label="What mattered most, by price group">
            <thead>
              <tr>
                <Th>
                  <span className="sr-only">Choice</span>
                </Th>
                <Th align="right">R99</Th>
                <Th align="right">R149</Th>
              </tr>
            </thead>
            <tbody>
              {funnel.matteredMost.map((row) => (
                <tr key={row.label}>
                  <Td>{row.label}</Td>
                  <Td align="right" className="whitespace-nowrap">
                    {countText(row.A)}
                  </Td>
                  <Td align="right" className="whitespace-nowrap">
                    {countText(row.B)}
                  </Td>
                </tr>
              ))}
            </tbody>
          </BoardTable>
          <Small>From TP34: what convinced her to join.</Small>
        </div>
      </div>

      <Small>
        Any figure from fewer than 5 women shows as &ldquo;fewer than 5&rdquo;. Each run is saved as a dated file. No changes to price
        or paywall during the pilot.
      </Small>
    </Window>
  );
}

export function H1Window({ h1 }: { h1: H1Table }) {
  const t = h1.total;
  return (
    <Window labelledBy="h1-title" title="H1 · Does she pay to be matched with a doctor?" summary="Pass 12% or more · fail under 5%">
      <Body>
        Paid within 30 days of first seeing the paywall, divided by everyone who saw it, per price group. Rows are the week she{" "}
        <strong>first saw the paywall</strong>, not the week she paid. A week stays open until 30 days after its last day.
      </Body>

      <BoardTable label="H1 by the week she first saw the paywall">
        <thead>
          <tr>
            <Th>Week she first saw the paywall</Th>
            <Th>Group</Th>
            <Th align="right">Saw paywall</Th>
            <Th align="right">Paid within 30 days</Th>
            <Th align="right">H1</Th>
            <Th>30-day window</Th>
          </tr>
        </thead>
        <tbody>
          {h1.rows.length === 0 && (
            <tr>
              <Td className="text-[#5A4236]">No one has seen the paywall yet.</Td>
              <Td />
              <Td />
              <Td />
              <Td />
              <Td />
            </tr>
          )}
          {h1.rows.map((r) => (
            <tr key={`${r.week}-${r.group}`}>
              <Td className="whitespace-nowrap">{r.weekLabel}</Td>
              <Td>{r.group}</Td>
              <Td align="right" className="whitespace-nowrap">
                {countText(r.saw)}
              </Td>
              <Td align="right" className="whitespace-nowrap">
                {countText(r.paid)}
              </Td>
              <Td align="right" className="whitespace-nowrap">
                {shareText(r.h1)}
              </Td>
              <Td>
                <Tag closed={r.closed}>{r.closed ? `Closed ${shortDate(r.windowEnds)}` : `Open until ${shortDate(r.windowEnds)}`}</Tag>
              </Td>
            </tr>
          ))}
          <tr className="font-bold">
            <Td className="whitespace-nowrap">All closed weeks</Td>
            <Td className="whitespace-nowrap">R99 · R149</Td>
            <Td align="right" className="whitespace-nowrap">
              {countText(t.R99.saw)} · {countText(t.R149.saw)}
            </Td>
            <Td align="right" className="whitespace-nowrap">
              {countText(t.R99.paid)} · {countText(t.R149.paid)}
            </Td>
            <Td align="right" className="whitespace-nowrap">
              {shareText(t.R99.h1)} · {shareText(t.R149.h1)}
            </Td>
            <Td />
          </tr>
        </tbody>
      </BoardTable>

      <Small>Open weeks are shown but left out of the total, so early weeks don&rsquo;t look worse than they are.</Small>
    </Window>
  );
}
