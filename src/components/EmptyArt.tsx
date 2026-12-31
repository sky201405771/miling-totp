import { ShieldCheck } from 'lucide-react';

/** 空状态插画：完全由 DOM + CSS 绘制，跟随明暗主题 */
export function EmptyArt() {
  return (
    <div className="empty-art" aria-hidden="true">
      <div className="empty-art__halo" />
      <div className="empty-art__grid" />
      <div className="empty-art__card empty-art__card--back" />
      <div className="empty-art__card empty-art__card--front">
        <div className="empty-art__row">
          <span className="empty-art__tile">G</span>
          <span className="empty-art__lines">
            <i />
            <i />
          </span>
          <span className="empty-art__mini-ring" />
        </div>
        <div className="empty-art__code">••• •••</div>
        <div className="empty-art__bar">
          <i />
        </div>
      </div>
      <div className="empty-art__ring">
        <span>30</span>
      </div>
      <div className="empty-art__shield">
        <ShieldCheck size={20} />
      </div>
    </div>
  );
}
