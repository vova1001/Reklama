import Nav from '../../features/workspace/Nav';
import type { Page } from '../../content/app';
// Нижняя навигация на телефоне — те же пункты, что в левой колонке.

interface Props {
  page: Page;
}
export default function BottomNav(props: Props & { children?: React.ReactNode }) {
  const { page } = props;

  return (
    <>
      <nav className="bn" aria-label="Разделы">
        <Nav page={page} variant="bottom" />
      </nav>
    </>
  );
}
