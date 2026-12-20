import Icon from '../../shared/ui/Icon';
export default function ZoneNav() {
  return (
    <>
      <nav className="zn" aria-label="Разделы для бизнеса и авторов" data-zonenav>
        <a href="#business" data-zone-link="business">
          <Icon name="store" size={18} />
          <span>Для бизнеса</span>
          <i aria-hidden="true"></i>
        </a>
        <a href="#creators" data-zone-link="creators">
          <Icon name="video" size={18} />
          <span>Для авторов</span>
          <i aria-hidden="true"></i>
        </a>
      </nav>
    </>
  );
}
