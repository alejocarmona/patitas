// Lector de pantalla: los íconos no deben sumarse a la etiqueta del botón.
// En Android, un botón sin accessibilityLabel une el texto de sus hijos con ", ",
// y el glifo del ícono contaba como texto: TalkBack leía "<glifo>, Atrás".
import { render, screen } from '@testing-library/react-native';
import { Feather, Ionicons } from '../components/ui/icons';
import ActionLink from '../components/ui/ActionLink';
import TopBar from '../components/ui/TopBar';

jest.mock('@expo/vector-icons', () => {
  const { Text } = require('react-native');
  const Icon = ({ name, ...props }) => <Text testID={`icon-${name}`} {...props}>{''}</Text>;
  return { Feather: Icon, Ionicons: Icon };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

function expectHidden(el) {
  expect(el.props.importantForAccessibility).toBe('no-hide-descendants');
  expect(el.props.accessibilityElementsHidden).toBe(true);
  expect(el.props.accessible).toBe(false);
}

test('Feather e Ionicons quedan ocultos para el lector de pantalla', async () => {
  await render(<><Feather name="home" /><Ionicons name="paw" /></>);
  expectHidden(screen.getByTestId('icon-home', { includeHiddenElements: true }));
  expectHidden(screen.getByTestId('icon-paw', { includeHiddenElements: true }));
});

test('el ícono del botón Atrás queda oculto y el botón dice "Atrás"', async () => {
  await render(<TopBar title="Cartilla" onBack={() => {}} />);
  expectHidden(screen.getByTestId('icon-chevron-left', { includeHiddenElements: true }));
  expect(screen.getByText('Atrás')).toBeTruthy();
});

test('una acción con ícono deja solo su texto visible al lector de pantalla', async () => {
  await render(<ActionLink icon="trash-2" label="Eliminar" onPress={() => {}} />);
  expectHidden(screen.getByTestId('icon-trash-2', { includeHiddenElements: true }));
  expect(screen.queryByTestId('icon-trash-2')).toBeNull();
  expect(screen.getByText('Eliminar')).toBeTruthy();
});
