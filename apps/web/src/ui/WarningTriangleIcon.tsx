import styles from './WarningTriangleIcon.module.css';

/** Lucide `TriangleAlert`. To be replaced by https://github.com/grasdouble/Lufa-Design-System/issues/139 */
export function WarningTriangleIcon({ size, title }: { size: 'xs' | 'sm'; title: string }) {
  return (
    <span role="img" aria-label={title} className={`${styles.icon} ${styles[size]}`}>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01" />
      </svg>
    </span>
  );
}
