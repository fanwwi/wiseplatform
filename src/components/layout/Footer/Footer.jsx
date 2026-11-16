import Link from "next/link";
import styles from "./Footer.module.css";

const phone = "13154030957";

const message = encodeURIComponent(
  "Hello! I'm interested in WISE and would like to learn more about your services.",
);

const whatsappLink = `https://wa.me/${phone}?text=${message}`;

function ArrowIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5 12h14M12 5l7 7-7 7"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.container}>
        <div className={styles.main}>
          <div className={styles.brand}>
            <Link href="/" className={styles.logo}>
              <img src="/assets/logo2.png" alt="WISE" />
            </Link>

            <p>
              Helping ambitious students find their way to global education.
            </p>
          </div>

          <div className={styles.column}>
            <h3>Explore</h3>
            <Link href="/#about">About us</Link>
          </div>

          <div className={styles.column}>
            <h3>Resources</h3>
            <a href={whatsappLink} target="_blank" rel="noopener noreferrer">
              Contact
            </a>
          </div>

          <div className={styles.column}>
            <h3>Get started</h3>
            <p>Ready to take the next step?</p>

            <Link href="/login" className={styles.footerLink}>
              Log in
              <ArrowIcon />
            </Link>
          </div>
        </div>

        <div className={styles.bottom}>
          <span>© 2026 WISE. All rights reserved.</span>
          <span>Built for your future.</span>
        </div>
      </div>
    </footer>
  );
}
