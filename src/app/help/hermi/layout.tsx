import { HelpFrame } from "../HelpFrame";

/** Meet Hermi: the member shell, or the page's own chrome. */
export default function HermiLayout({ children }: { children: React.ReactNode }) {
  return <HelpFrame publicNav={false}>{children}</HelpFrame>;
}
