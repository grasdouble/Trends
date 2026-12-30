import type { HowItWorksSection } from '../routing.ts';
import type { OverlayLinkProps } from '../ui/OverlayLink.tsx';
import { howItWorksHref, openHowItWorks } from '../routing.ts';
import { OverlayLink } from '../ui/OverlayLink.tsx';
import styles from './HowItWorksLink.module.css';

export type HowItWorksLinkProps = Omit<OverlayLinkProps, 'href' | 'onOpen'> & {
  /** Without it, the start of the page. */
  section?: HowItWorksSection;
};

/** Opens How it works over the current page. */
export function HowItWorksLink({ section, className = styles.link, ...props }: HowItWorksLinkProps) {
  const target = section ?? null;
  return (
    <OverlayLink {...props} className={className} href={howItWorksHref(target)} onOpen={() => openHowItWorks(target)} />
  );
}
