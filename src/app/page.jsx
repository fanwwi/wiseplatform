import Link from "next/link";
import Header from "@/components/layout/Header/Header";
import Footer from "@/components/layout/Footer/Footer";
import styles from "./page.module.css";

const features = [
  {
    number: "01",
    title: "Your personal admission path",
    description:
      "A roadmap tailored to your goals, academic profile, chosen countries and university requirements.",
    icon: "◎",
  },
  {
    number: "02",
    title: "Everything in one place",
    description:
      "Keep your applications, documents, deadlines and educational resources organized.",
    icon: "▤",
  },
  {
    number: "03",
    title: "Guidance that moves you forward",
    description:
      "Work with your personal curator, receive feedback and track your progress at every stage.",
    icon: "↗",
  },
];

const steps = [
  {
    number: "01",
    title: "Create your profile",
    description:
      "Tell us about your academic background, interests and university goals.",
  },
  {
    number: "02",
    title: "Build your roadmap",
    description:
      "Get an individual admission plan based on your ambitions and priorities.",
  },
  {
    number: "03",
    title: "Work on your goals",
    description:
      "Complete assignments, prepare documents and receive feedback from your curator.",
  },
  {
    number: "04",
    title: "Move towards admission",
    description:
      "Track deadlines, manage applications and take the next step towards your future.",
  },
];

function ArrowIcon({ diagonal = false }) {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      {diagonal ? (
        <path
          d="M7 17L17 7M7 7h10v10"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M5 12h14M12 5l7 7-7 7"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

function DashboardPreview() {
  return (
    <div className={styles.visual}>
      <div className={styles.visualGlow} />

      <div className={styles.visualCircle}>
        <span>W</span>
      </div>

      <div className={styles.floatingBadge}>
        <div className={styles.badgeIcon}>✓</div>
        <div>
          <strong>You're making progress</strong>
          <span>Your journey is on track</span>
        </div>
      </div>

      <div className={styles.dashboard}>
        <div className={styles.dashboardTop}>
          <div className={styles.dashLogo}>
            <span>W</span>
            WISE
          </div>

          <div className={styles.dashTopRight}>
            <div className={styles.notification}>3</div>
            <div className={styles.avatar}>F</div>
          </div>
        </div>

        <div className={styles.dashboardBody}>
          <span className={styles.dashEyebrow}>STUDENT DASHBOARD</span>

          <h3>Good morning, Adilet</h3>
          <p>Let's make progress towards your future.</p>

          <div className={styles.progressCard}>
            <div className={styles.progressHeader}>
              <div>
                <span>Admission journey</span>
                <strong>68% completed</strong>
              </div>
              <span className={styles.progressPercent}>68%</span>
            </div>

            <div className={styles.progressTrack}>
              <div className={styles.progressFill} />
            </div>

            <div className={styles.progressBottom}>
              <span>Keep up the great work!</span>
              <span>68 / 100</span>
            </div>
          </div>

          <div className={styles.dashSectionHeader}>
            <strong>Your next steps</strong>
            <span>
              View all <ArrowIcon />
            </span>
          </div>

          <div className={styles.task}>
            <div className={styles.taskIcon}>✎</div>
            <div className={styles.taskInfo}>
              <strong>Personal statement</strong>
              <span>Application documents</span>
            </div>
            <span className={styles.taskStatus}>In progress</span>
          </div>

          <div className={styles.task}>
            <div className={styles.taskIcon}>◎</div>
            <div className={styles.taskInfo}>
              <strong>University shortlist</strong>
              <span>University research</span>
            </div>
            <span className={styles.taskDone}>✓</span>
          </div>

          <div className={styles.task}>
            <div className={styles.taskIcon}>▤</div>
            <div className={styles.taskInfo}>
              <strong>IELTS preparation</strong>
              <span>Test preparation</span>
            </div>
            <span className={styles.taskStatusUpcoming}>Upcoming</span>
          </div>
        </div>
      </div>

      <div className={styles.floatingCard}>
        <div className={styles.floatingCardIcon}>🕮</div>
        <div>
          <strong>Your next milestone</strong>
          <span>Application preparation</span>
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <main className={styles.page}>
      <Header />

      {/* HERO */}
      <section className={styles.hero}>
        <div className={styles.heroContainer}>
          <div className={styles.heroContent}>
            <div className={styles.eyebrow}>
              <span className={styles.eyebrowDot} />
              YOUR FUTURE. YOUR JOURNEY.
            </div>

            <h1>
              Your path to a
              <br />
              <span>world-class</span>
              <br />
              education.
            </h1>

            <p className={styles.heroDescription}>
              Everything you need to navigate your university admission journey.
              One platform, a personalized roadmap and guidance every step of
              the way.
            </p>

            <div className={styles.heroActions}>
              <Link href="/register" className={styles.primaryButton}>
                Start your journey
                <ArrowIcon />
              </Link>
            </div>

            <div className={styles.heroNote}>
              <div className={styles.noteAvatars}>
                <span>W</span>
                <span>✦</span>
                <span>+</span>
              </div>

              <p>
                Your ambitions deserve
                <strong> a clear direction.</strong>
              </p>
            </div>
          </div>

          <DashboardPreview />
        </div>

        <div className={styles.heroBottom}>
          <span>BUILT AROUND YOUR AMBITIONS</span>
          <span className={styles.scrollLine} />
          <span>01 / 04</span>
        </div>
      </section>

      {/* STATS */}
      <section className={styles.stats}>
        <div className={styles.statsInner}>
          <div className={styles.statsIntro}>
            <span>WISE AT A GLANCE</span>
            <p>Creating opportunities beyond borders.</p>
          </div>

          <div className={styles.statItem}>
            <strong>
              1,000<span>+</span>
            </strong>
            <span>Students</span>
          </div>

          <div className={styles.statItem}>
            <strong>
              7<span>+</span>
            </strong>
            <span>Countries</span>
          </div>

          <div className={styles.statItem}>
            <strong>
              10<span>+</span>
            </strong>
            <span>Study directions</span>
          </div>

          <div className={styles.statItem}>
            <strong>
              3<span>+</span>
            </strong>
            <span>Years of experience</span>
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section className={styles.features} id="about">
        <div className={styles.sectionContainer}>
          <div className={styles.sectionHeading}>
            <div>
              <span className={styles.sectionEyebrow}>WHY CHOOSE WISE</span>

              <h2>
                More than a platform.
                <br />
                <span>A smarter way forward.</span>
              </h2>
            </div>

            <p>
              University admissions can be complicated. WISE brings every
              important part of your journey together in one organized space.
            </p>
          </div>

          <div className={styles.featureGrid}>
            {features.map((feature) => (
              <article className={styles.featureCard} key={feature.number}>
                <div className={styles.featureTop}>
                  <span className={styles.featureNumber}>{feature.number}</span>

                  <span className={styles.featureIcon}>{feature.icon}</span>
                </div>

                <h3>{feature.title}</h3>
                <p>{feature.description}</p>

                <Link href="/services" className={styles.featureLink}>
                  Discover more <ArrowIcon />
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className={styles.process}>
        <div className={styles.sectionContainer}>
          <div className={styles.processHeading}>
            <span className={styles.sectionEyebrow}>
              YOUR JOURNEY WITH WISE
            </span>

            <h2>
              Big ambitions.
              <br />
              <span>Clear next steps.</span>
            </h2>

            <p>
              A structured admission process that adapts to you, not the other
              way around.
            </p>
          </div>

          <div className={styles.steps}>
            {steps.map((step) => (
              <article className={styles.step} key={step.number}>
                <div className={styles.stepNumber}>{step.number}</div>

                <div className={styles.stepLine} />

                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className={styles.cta}>
        <div className={styles.ctaInner}>
          <div className={styles.ctaDecor} />

          <span className={styles.ctaEyebrow}>
            THE NEXT CHAPTER STARTS WITH YOU
          </span>

          <h2>
            Your future is bigger
            <br />
            than borders.
          </h2>

          <p>
            Start building your path to international education with WISE. Your
            journey begins here.
          </p>

          <Link href="/register" className={styles.ctaButton}>
            Get started with WISE
            <ArrowIcon />
          </Link>
        </div>
      </section>

      <Footer />
    </main>
  );
}
