"use client";

import { useMemo, useState } from "react";
import {
  Search,
  ExternalLink,
  BookOpen,
  GraduationCap,
  FileText,
  Languages,
  Wallet,
  Lightbulb,
  Clock3,
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Globe2,
  Video,
  Headphones,
  ClipboardList,
} from "lucide-react";

import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "./Resources.module.css";

const categories = [
  { id: "all", label: "All resources" },
  { id: "applications", label: "Applications" },
  { id: "tests", label: "Tests & exams" },
  { id: "essays", label: "Essays" },
  { id: "financial", label: "Financial aid" },
  { id: "guides", label: "Guides" },
];

const resources = [
  {
    id: 1,
    title: "Common Application",
    description:
      "Explore universities, complete your application and submit it to participating colleges.",
    category: "applications",
    type: "Platform",
    icon: GraduationCap,
    color: "blue",
    duration: "Application platform",
    url: "https://www.commonapp.org/",
    featured: true,
  },
  {
    id: 2,
    title: "College Board SAT",
    description:
      "Official SAT information, registration, practice tests and preparation materials.",
    category: "tests",
    type: "Official website",
    icon: ClipboardList,
    color: "purple",
    duration: "Self-paced",
    url: "https://satsuite.collegeboard.org/sat",
  },
  {
    id: 3,
    title: "IELTS Official",
    description:
      "Learn about IELTS Academic, test formats, preparation resources and registration.",
    category: "tests",
    type: "Official website",
    icon: Languages,
    color: "orange",
    duration: "Self-paced",
    url: "https://ielts.org/",
  },
  {
    id: 4,
    title: "CSS Profile",
    description:
      "Complete the financial aid application used by many colleges and universities.",
    category: "financial",
    type: "Application",
    icon: Wallet,
    color: "green",
    duration: "Application platform",
    url: "https://cssprofile.collegeboard.org/",
  },
  {
    id: 5,
    title: "EducationUSA",
    description:
      "Find reliable guidance on studying in the United States, applications and student visas.",
    category: "guides",
    type: "Guidance",
    icon: Globe2,
    color: "blue",
    duration: "Self-paced",
    url: "https://educationusa.state.gov/",
  },
  {
    id: 6,
    title: "MIT Admissions",
    description:
      "Explore application requirements, essays, deadlines and advice directly from MIT.",
    category: "applications",
    type: "University guide",
    icon: GraduationCap,
    color: "red",
    duration: "Self-paced",
    url: "https://mitadmissions.org/",
  },
  {
    id: 7,
    title: "Purdue Online Writing Lab",
    description:
      "Improve academic writing, grammar, citations and essay structure with practical guides.",
    category: "essays",
    type: "Learning materials",
    icon: FileText,
    color: "orange",
    duration: "Self-paced",
    url: "https://owl.purdue.edu/",
  },
  {
    id: 8,
    title: "Khan Academy",
    description:
      "Practice mathematics, reading and other academic subjects with free learning materials.",
    category: "tests",
    type: "Learning platform",
    icon: BookOpen,
    color: "green",
    duration: "Self-paced",
    url: "https://www.khanacademy.org/",
  },
  {
    id: 9,
    title: "BigFuture Scholarships",
    description:
      "Explore scholarship opportunities and learn how to plan for college costs.",
    category: "financial",
    type: "Scholarship guide",
    icon: Lightbulb,
    color: "purple",
    duration: "Self-paced",
    url: "https://bigfuture.collegeboard.org/",
  },
  {
    id: 10,
    title: "TED-Ed",
    description:
      "Watch educational lessons and develop critical thinking across different subjects.",
    category: "guides",
    type: "Video lessons",
    icon: Video,
    color: "red",
    duration: "5–15 min",
    url: "https://ed.ted.com/",
  },
  {
    id: 11,
    title: "BBC Learning English",
    description:
      "Develop English vocabulary, listening and speaking skills through free lessons.",
    category: "tests",
    type: "Learning materials",
    icon: Headphones,
    color: "blue",
    duration: "Self-paced",
    url: "https://www.bbc.co.uk/learningenglish",
  },
  {
    id: 12,
    title: "College Essay Guy",
    description:
      "Find practical advice and exercises for brainstorming and writing college essays.",
    category: "essays",
    type: "Essay guide",
    icon: FileText,
    color: "orange",
    duration: "Self-paced",
    url: "https://www.collegeessayguy.com/",
  },
];

export default function ResourcesPage() {
  const [activeCategory, setActiveCategory] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [savedResources, setSavedResources] = useState([]);

  const filteredResources = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return resources.filter((resource) => {
      const matchesCategory =
        activeCategory === "all" || resource.category === activeCategory;

      const matchesSearch =
        !query ||
        resource.title.toLowerCase().includes(query) ||
        resource.description.toLowerCase().includes(query) ||
        resource.type.toLowerCase().includes(query);

      return matchesCategory && matchesSearch;
    });
  }, [activeCategory, searchQuery]);

  const toggleSaved = (id) => {
    setSavedResources((prev) =>
      prev.includes(id)
        ? prev.filter((resourceId) => resourceId !== id)
        : [...prev, id],
    );
  };

  const featuredResource = resources.find((resource) => resource.featured);

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar />

      <main className={styles.mainArea}>
        <Header />

        <div className={styles.page}>
          <div className={styles.breadcrumb}>
            <span>Dashboard</span>
            <span className={styles.breadcrumbDivider}>/</span>
            <span className={styles.currentBreadcrumb}>Resources</span>
          </div>

          <section className={styles.pageHeading}>
            <div>
              <h1>Resources</h1>
              <p>Everything you need to prepare for your university journey.</p>
            </div>

            <div className={styles.resourceCount}>
              <BookOpen size={17} />
              <span>{resources.length} resources available</span>
            </div>
          </section>

          <section className={styles.featuredSection}>
            <div className={styles.featuredContent}>
              <div className={styles.featuredLabel}>
                <span className={styles.featuredDot} />
                FEATURED RESOURCE
              </div>

              <h2>{featuredResource.title}</h2>

              <p>{featuredResource.description}</p>

              <a
                href={featuredResource.url}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.featuredButton}
              >
                Explore resource
                <ArrowUpRight size={17} />
              </a>
            </div>

            <div className={styles.featuredIllustration}>
              <div className={styles.featuredCircle}>
                <GraduationCap size={76} strokeWidth={1.35} />
              </div>
              <div className={styles.floatingIconOne}>
                <FileText size={22} />
              </div>
              <div className={styles.floatingIconTwo}>
                <Globe2 size={22} />
              </div>
              <div className={styles.floatingIconThree}>
                <BookOpen size={21} />
              </div>
            </div>
          </section>

          <section className={styles.librarySection}>
            <div className={styles.sectionHeader}>
              <div>
                <h2>Resource library</h2>
                <p>Explore materials selected to support your applications.</p>
              </div>

              <span className={styles.resultCount}>
                {filteredResources.length} results
              </span>
            </div>

            <div className={styles.toolbar}>
              <div className={styles.searchBox}>
                <Search size={18} />
                <input
                  type="search"
                  placeholder="Search resources..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>

            <div className={styles.categoryList}>
              {categories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  className={`${styles.categoryButton} ${
                    activeCategory === category.id ? styles.categoryActive : ""
                  }`}
                  onClick={() => setActiveCategory(category.id)}
                >
                  {category.label}
                </button>
              ))}
            </div>

            <div className={styles.resourceGrid}>
              {filteredResources.length > 0 ? (
                filteredResources.map((resource) => {
                  const Icon = resource.icon;
                  const isSaved = savedResources.includes(resource.id);

                  return (
                    <article className={styles.resourceCard} key={resource.id}>
                      <div className={styles.cardTop}>
                        <div
                          className={`${styles.resourceIcon} ${
                            styles[resource.color]
                          }`}
                        >
                          <Icon size={23} strokeWidth={1.9} />
                        </div>

                        <button
                          type="button"
                          className={`${styles.saveButton} ${
                            isSaved ? styles.saved : ""
                          }`}
                          onClick={() => toggleSaved(resource.id)}
                          aria-label={
                            isSaved ? "Remove bookmark" : "Save resource"
                          }
                          title={isSaved ? "Remove bookmark" : "Save resource"}
                        >
                          {isSaved ? (
                            <BookmarkCheck size={19} />
                          ) : (
                            <Bookmark size={19} />
                          )}
                        </button>
                      </div>

                      <div className={styles.cardContent}>
                        <span className={styles.resourceType}>
                          {resource.type}
                        </span>

                        <h3>{resource.title}</h3>

                        <p>{resource.description}</p>
                      </div>

                      <div className={styles.cardBottom}>
                        <div className={styles.duration}>
                          <Clock3 size={14} />
                          <span>{resource.duration}</span>
                        </div>

                        <a
                          href={resource.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.openLink}
                          aria-label={`Open ${resource.title}`}
                        >
                          <span>Open</span>
                          <ExternalLink size={15} />
                        </a>
                      </div>
                    </article>
                  );
                })
              ) : (
                <div className={styles.emptyState}>
                  <div className={styles.emptyIcon}>
                    <Search size={27} />
                  </div>
                  <h3>No resources found</h3>
                  <p>Try changing your search or selecting another category.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setActiveCategory("all");
                    }}
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </div>
          </section>

          <section className={styles.helpBanner}>
            <div className={styles.helpIcon}>
              <Lightbulb size={22} />
            </div>
            <div>
              <h3>Need help with your application?</h3>
              <p>
                Your mentor can help you choose the right resources and plan
                your next steps.
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
