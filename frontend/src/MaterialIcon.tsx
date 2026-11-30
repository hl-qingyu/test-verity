import { Icon } from './Icon';

const sourceIcons: Record<string, string> = { github: 'git', link: 'link', directory: 'folder' };

export function MaterialIcon({ kind }: { kind: string }) {
  const label = kind.toLowerCase();
  const icon = sourceIcons[label];
  return (
    <span aria-hidden="true" className="material-icon" data-kind={label}>
      {icon ? <Icon name={icon} /> : label.slice(0, 5).toUpperCase()}
    </span>
  );
}
