import "./App.css";
import { IntervalQuiz } from "./IntervalQuiz";

export function App() {
  return (
    <>
      <main>
        <h1>Ear Trainer</h1>
        <IntervalQuiz />
      </main>
      <footer>
        Piano samples: Salamander Grand Piano by Alexander Holm,{" "}
        <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>.
      </footer>
    </>
  );
}
