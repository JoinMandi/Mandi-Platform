import Link from "next/link";
import {
  BarRow,
  BodyText,
  KpiTile,
  SectionLabel,
  SmallText,
  TableBox,
  Tag,
  Td,
  Th,
  Window,
} from "@/components/admin/Board";
import { COMPLETED_TARGET_HIGH, COMPLETED_TARGET_LOW } from "@/lib/domain/funnel";
import { fetchFunnel } from "@/server/actions/funnel";

export const dynamic = "force-dynamic";

const pickerClass =
  "inline-flex h-7 w-7 items-center justify-center rounded-full border-[1.5px] border-[#A63A1F]/40 bg-white/70 text-[13px] font-bold text-[#A63A1F]";

/** TP70 (weekly funnel) and TP70b (H1, Gate 1). */
export default async function FunnelPage({ searchParams }: { searchParams: { week?: string } }) {
  const view = await fetchFunnel(searchParams.week);
  const markerAt = `${(COMPLETED_TARGET_LOW / COMPLETED_TARGET_HIGH) * 100}%`;

  const picker = (
    <nav aria-label="Week" className="flex items-center gap-1">
      <Link href={`/admin/funnel?week=${view.previousWeek}`} className={pickerClass} aria-label="Previous week">
        ‹
      </Link>
      {view.nextWeek ? (
        <Link href={`/admin/funnel?week=${view.nextWeek}`} className={pickerClass} aria-label="Next week">
          ›
        </Link>
      ) : (
        <span className={`${pickerClass} opacity-40`} aria-hidden="true">
          ›
        </span>
      )}
    </nav>
  );

  return (
    <div className="flex flex-col gap-8 p-4 sm:p-6 md:p-10">
      <Window title={`Weekly funnel · ${view.title}`} titleExtra={picker} summary="Every Monday to Evelien and Busi">
        {/* 1. Progress towards 800 to 1,000 completed questionnaires */}
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <SectionLabel>Completed questionnaires, towards 800 to 1,000</SectionLabel>
            <p className="text-[12px] text-[#5A4236]">
              <strong className="text-[#2C1810]">{view.progress.value}</strong> so far
            </p>
          </div>
          <div className="relative mt-2 h-[16px] rounded-full bg-[#FBE3CC]">
            <div
              className="h-full rounded-full bg-[linear-gradient(90deg,#FFC94F,#F47B4C)]"
              style={{ width: `${view.progress.share * 100}%` }}
            />
            <div className="absolute -top-[3px] h-[22px] w-[2px] bg-[#673C33]" style={{ left: markerAt }} aria-hidden="true" />
          </div>
          <div className="relative mt-1 h-4 text-[11px] text-[#5A4236]">
            <span className="absolute left-0">0</span>
            <span className="absolute -translate-x-1/2" style={{ left: markerAt }}>
              800
            </span>
            <span className="absolute right-0">1,000</span>
          </div>
        </div>

        {/* 2. Six KPI tiles */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {view.kpis.map((k) => (
            <KpiTile key={k.label} label={k.label} value={k.value} />
          ))}
        </div>

        {/* 3. Three columns, 30 px apart */}
        <div className="grid gap-[30px] lg:grid-cols-3">
          <div className="flex flex-col gap-2">
            <SectionLabel>Completed, by source</SectionLabel>
            {view.bySource.map((b) => (
              <BarRow key={b.label} {...b} />
            ))}
          </div>
          <div className="flex flex-col gap-2">
            <SectionLabel>Completed, by language</SectionLabel>
            {view.byLanguage.map((b) => (
              <BarRow key={b.label} {...b} />
            ))}
            <SectionLabel className="mt-4">Saw paywall, by price group</SectionLabel>
            {view.paywallByGroup.map((b) => (
              <BarRow key={b.label} {...b} />
            ))}
            <SmallText>The two should stay roughly even; if not, check the random split.</SmallText>
          </div>
          <div className="flex flex-col gap-2">
            <SectionLabel>What mattered most, by price group</SectionLabel>
            <TableBox>
              <thead>
                <tr>
                  <Th>
                    <span className="sr-only">Chose</span>
                  </Th>
                  <Th>R99</Th>
                  <Th>R149</Th>
                </tr>
              </thead>
              <tbody>
                {view.mattered.map((m) => (
                  <tr key={m.label}>
                    <Td className="font-semibold">{m.label}</Td>
                    <Td>{m.r99}</Td>
                    <Td>{m.r149}</Td>
                  </tr>
                ))}
              </tbody>
            </TableBox>
            <SmallText>From TP34: what convinced her to join.</SmallText>
          </div>
        </div>

        <SmallText>
          Any figure from fewer than 5 women shows as &ldquo;fewer than 5&rdquo;. Each run is saved as a dated file. No
          changes to price or paywall during the pilot.
        </SmallText>
      </Window>

      <Window title="H1 · Does she pay to be matched with a doctor?" summary="Pass 12% or more · fail under 5%">
        <BodyText>
          Paid within 30 days of first seeing the paywall, divided by everyone who saw it, per price group. Rows are the
          week she <strong>first saw the paywall</strong>, not the week she paid. A week stays open until 30 days after
          its last day.
        </BodyText>
        {view.h1.rows.length === 0 ? (
          <SmallText>No one has seen the paywall yet.</SmallText>
        ) : (
          <TableBox>
            <thead>
              <tr>
                <Th>Week she first saw the paywall</Th>
                <Th>Group</Th>
                <Th>Saw paywall</Th>
                <Th>Paid within 30 days</Th>
                <Th>H1</Th>
                <Th>30-day window</Th>
              </tr>
            </thead>
            <tbody>
              {view.h1.rows.map((r) => (
                <tr key={`${r.week}-${r.group}`}>
                  <Td className="whitespace-nowrap">{r.week}</Td>
                  <Td>{r.group}</Td>
                  <Td>{r.saw}</Td>
                  <Td>{r.paid}</Td>
                  <Td>{r.h1}</Td>
                  <Td>
                    <Tag open={!r.closed}>{r.window}</Tag>
                  </Td>
                </tr>
              ))}
              {view.h1.total && (
                <tr className="font-bold">
                  <Td>All closed weeks</Td>
                  <Td className="whitespace-nowrap">R99 · R149</Td>
                  <Td className="whitespace-nowrap">{view.h1.total.saw}</Td>
                  <Td className="whitespace-nowrap">{view.h1.total.paid}</Td>
                  <Td className="whitespace-nowrap">{view.h1.total.h1}</Td>
                  <Td />
                </tr>
              )}
            </tbody>
          </TableBox>
        )}
        <SmallText>Open weeks are shown but left out of the total, so early weeks don&apos;t look worse than they are.</SmallText>
      </Window>
    </div>
  );
}
