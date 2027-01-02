import Header from './Header';

export default function PublicNotice({ title }: { title?: string }) {
  return (
    <>
      <Header />
      <main className="on-dark soon">
        <div className="w">
          <p className="lead" style={{ margin: '0 0 16px' }}>
            {title ?? '404'}
          </p>
          <h1>{title ? 'Скоро' : 'Страница не найдена'}</h1>
          <p>
            {title
              ? `Раздел «${title}» сейчас в работе. А пока — посмотрите, как устроен сервис.`
              : 'Такого адреса нет. Возможно, ссылка устарела.'}
          </p>
          <div className="cta">
            <a className="btn b-l" href="/">
              На главную
            </a>
            <a className="btn b-ol" href="/#faq">
              Частые вопросы
            </a>
          </div>
        </div>
      </main>
    </>
  );
}
