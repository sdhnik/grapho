import { Header } from './ui.jsx';

export function Later({ title, text }) {
  return (
    <>
      <Header title={title} cls="page" />
      <main class="main">
        <div class="card">
          <h2>Скоро</h2>
          <p class="sub">{text}</p>
        </div>
      </main>
    </>
  );
}
