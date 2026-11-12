import { ThemeToggle } from "@/components/ThemeToggle/ThemeToggle";
import styles from "./page.module.scss";

export default function Home() {
  return (
    <div className={styles.page}>
      <main className={styles.main}>
        <h1>Veterinaria</h1>
        <p>Clinic management system — under construction.</p>
        <ThemeToggle />
      </main>
    </div>
  );
}
