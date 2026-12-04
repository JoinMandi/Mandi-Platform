import { HelpFrame } from "../HelpFrame";

/** Help, Medical aid, Your scheme, Partner: the member shell, or the public top bar. */
export default function HelpNavLayout({ children }: { children: React.ReactNode }) {
  return <HelpFrame publicNav>{children}</HelpFrame>;
}
