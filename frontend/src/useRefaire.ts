import { useEffect, useRef } from "react";
import { useLangue } from "./langue";

/** Après un changement de langue, redemande au serveur ce qui est déjà affiché. */
export function useRefaire(refaire: () => void) {
  const langue = useLangue();
  const affichee = useRef(langue);
  const derniere = useRef(refaire);
  derniere.current = refaire;
  useEffect(() => {
    if (affichee.current === langue) return;
    affichee.current = langue;
    derniere.current();
  }, [langue]);
}
