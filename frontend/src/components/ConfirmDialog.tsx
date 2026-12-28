import { useEffect, useRef } from "react";
import { t } from "../langue";

interface Props {
  title: string;
  text: string;
  action: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Confirmation avant une suppression définitive : l'arrière-plan s'assombrit, Échap ou un clic dehors annule. */
export function ConfirmDialog({ title, text, action, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => e.target === e.currentTarget && onCancel()}
    >
      <div className="dialog__body">
        <h2 className="dialog__title" id="dialog-title">
          {title}
        </h2>
        <p className="dialog__text">{text}</p>
        <div className="dialog__actions">
          <button type="button" className="act button button--ghost" onClick={onCancel}>
            {t("Annuler", "Cancel")}
          </button>
          <button type="button" className="act button button--danger" onClick={onConfirm}>
            {action}
          </button>
        </div>
      </div>
    </dialog>
  );
}
