import { Feather as RawFeather, Ionicons as RawIonicons } from '@expo/vector-icons';

// Íconos decorativos, ocultos para el lector de pantalla.
// En Android, un botón sin accessibilityLabel arma su descripción uniendo el texto
// de sus hijos con ", ". El glifo de la fuente de íconos cuenta como texto, así que
// TalkBack leía "<glifo>, Atrás". Ocultar el ícono deja solo la etiqueta real.
// Un botón que es solo ícono debe llevar su propio accessibilityLabel.
const hidden = {
  accessible: false,
  importantForAccessibility: 'no-hide-descendants',
  accessibilityElementsHidden: true,
};

export function Feather(props) {
  return <RawFeather {...hidden} {...props} />;
}

export function Ionicons(props) {
  return <RawIonicons {...hidden} {...props} />;
}
