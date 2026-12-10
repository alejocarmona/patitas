// Modo invitado: "Probar sin cuenta" (sesión anónima con prueba de aceptación) y su paso a cuenta
// (vínculo que conserva el uid, y por tanto la mascota y la cartilla).
import { Alert } from 'react-native';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

const mockSetDoc = jest.fn(() => Promise.resolve());
const mockTrack = { signUp: jest.fn(), login: jest.fn(), guestUpgraded: jest.fn() };
const mockAuth = { currentUser: null };
const mockLink = jest.fn();
const mockGoogleSignOut = jest.fn(async () => {});

jest.mock('../firebase', () => ({ auth: () => mockAuth, db: () => 'DB' }));
jest.mock('@react-native-firebase/firestore', () => ({
  doc: (_db, ...p) => ({ path: p.join('/') }),
  setDoc: (...a) => mockSetDoc(...a),
  getDoc: jest.fn(async () => ({ exists: () => false, data: () => null })),
  serverTimestamp: () => 'SERVER_TS',
}));
jest.mock('@react-native-firebase/auth', () => ({
  signInAnonymously: jest.fn(async () => {
    const user = { uid: 'anon1', isAnonymous: true, email: null, displayName: null, metadata: {} };
    mockAuth.currentUser = user;
    return { user };
  }),
  linkWithCredential: (...a) => mockLink(...a),
  reload: jest.fn(async () => {}),
  updateProfile: jest.fn(async () => {}),
  signInWithCredential: jest.fn(async () => ({ user: { uid: 'g1', email: 'g@x.co' }, additionalUserInfo: { isNewUser: true } })),
  createUserWithEmailAndPassword: jest.fn(),
  signInWithEmailAndPassword: jest.fn(),
  sendPasswordResetEmail: jest.fn(),
  GoogleAuthProvider: { credential: jest.fn(() => 'GOOGLE_CRED') },
  EmailAuthProvider: { credential: jest.fn((e, p) => `EMAIL_CRED:${e}:${p}`) },
  signOut: jest.fn(),
  reauthenticateWithCredential: jest.fn(),
  getIdTokenResult: jest.fn(),
  deleteUser: jest.fn(),
}));
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: jest.fn(),
    hasPlayServices: jest.fn(async () => true),
    signIn: jest.fn(async () => ({ type: 'success', data: { idToken: 'tok' } })),
    signOut: (...a) => mockGoogleSignOut(...a),
  },
  isSuccessResponse: (r) => r?.type === 'success',
}));
jest.mock('../services/analytics', () => ({ track: mockTrack, setPetSpecies: jest.fn(), logEvent: jest.fn(), setAnalyticsEnabled: jest.fn() }));
jest.mock('@expo/vector-icons', () => {
  const { Text } = require('react-native');
  const Icon = ({ name }) => <Text>{`icon-${name}`}</Text>;
  return { Feather: Icon, Ionicons: Icon };
});

const legal = require('../constants/legal');
const Login = require('../app/login').default;
const { continueAsGuest, linkGoogle, linkEmail, authErrorMessage } = require('../services/auth');

const linkedAs = (extra) =>
  mockLink.mockImplementation(async (user) => {
    Object.assign(user, { isAnonymous: false }, extra);
    return { user };
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.currentUser = null;
  mockSetDoc.mockImplementation(() => Promise.resolve());
});

describe('Probar sin cuenta', () => {
  test('el login lo ofrece bajo el texto de aceptación y crea la sesión de invitado', async () => {
    await renderRouter({ index: Login });
    expect(screen.getByText(/Al continuar aceptas los/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Probar sin cuenta'));
    await waitFor(() => expect(mockSetDoc).toHaveBeenCalledTimes(1));
    expect(mockAuth.currentUser).toMatchObject({ uid: 'anon1', isAnonymous: true });
  });

  test('guarda la prueba de aceptación (Ley 1581) y registra sign_up guest', async () => {
    await continueAsGuest();
    const [ref, data, opts] = mockSetDoc.mock.calls[0];
    expect(ref.path).toBe('users/anon1');
    expect(data).toMatchObject({ uid: 'anon1', email: '', acceptedTermsAt: 'SERVER_TS', termsVersion: legal.TERMS_VERSION });
    expect(opts).toEqual({ merge: true });
    expect(mockTrack.signUp).toHaveBeenCalledWith('guest');
  });

  test('sin el proveedor anónimo activo en Firebase: mensaje claro', () => {
    expect(authErrorMessage({ code: 'auth/admin-restricted-operation' })).toMatch(/aún no está disponible/);
  });
});

describe('el invitado crea su cuenta', () => {
  beforeEach(async () => {
    await continueAsGuest();
    jest.clearAllMocks();
  });

  test('con Google: vincula (mismo uid), completa users/{uid} sin tocar la aceptación', async () => {
    linkedAs({ email: 'g@x.co', displayName: 'Gina' });
    const user = await linkGoogle();
    expect(mockLink).toHaveBeenCalledWith(expect.objectContaining({ uid: 'anon1' }), 'GOOGLE_CRED');
    expect(user.uid).toBe('anon1');
    const [ref, data] = mockSetDoc.mock.calls[0];
    expect(ref.path).toBe('users/anon1');
    expect(data).toMatchObject({ email: 'g@x.co', name: 'Gina' });
    expect(data).not.toHaveProperty('acceptedTermsAt');
    expect(mockTrack.guestUpgraded).toHaveBeenCalledWith('google');
    expect(mockTrack.signUp).not.toHaveBeenCalled();
  });

  test('con correo: vincula con la credencial de correo y guarda el nombre', async () => {
    linkedAs({ email: 'ana@x.co' });
    await linkEmail('Ana', ' ana@x.co ', 'secreta1');
    expect(mockLink).toHaveBeenCalledWith(expect.objectContaining({ uid: 'anon1' }), 'EMAIL_CRED:ana@x.co:secreta1');
    expect(mockSetDoc.mock.calls[0][1]).toMatchObject({ name: 'Ana', email: 'ana@x.co' });
    expect(mockTrack.guestUpgraded).toHaveBeenCalledWith('password');
  });

  test('cuenta de Google que ya existe: no se vincula, se cierra el selector y el mensaje lo explica', async () => {
    mockLink.mockRejectedValue(Object.assign(new Error('x'), { code: 'auth/credential-already-in-use' }));
    await expect(linkGoogle()).rejects.toMatchObject({ code: 'auth/credential-already-in-use' });
    expect(mockGoogleSignOut).toHaveBeenCalled();
    expect(mockSetDoc).not.toHaveBeenCalled();
    expect(authErrorMessage({ code: 'auth/credential-already-in-use' })).toMatch(/ya está registrada/);
  });

  test('correo ya registrado: mensaje existente', async () => {
    mockLink.mockRejectedValue(Object.assign(new Error('x'), { code: 'auth/email-already-in-use' }));
    await expect(linkEmail('Ana', 'ana@x.co', 'secreta1')).rejects.toMatchObject({ code: 'auth/email-already-in-use' });
    expect(mockSetDoc).not.toHaveBeenCalled();
  });

  test('si no es invitado no intenta vincular', async () => {
    mockAuth.currentUser = { uid: 'u9', isAnonymous: false };
    await expect(linkEmail('A', 'a@x.co', 'secreta1')).rejects.toMatchObject({ code: 'patitas/not-guest' });
    expect(mockLink).not.toHaveBeenCalled();
  });

  test('pantalla en modo vínculo: sin "Probar sin cuenta" ni "Continuar con correo", y vincula al registrarse', async () => {
    linkedAs({ email: 'ana@x.co' });
    const CrearCuenta = () => <Login upgrade />;
    await renderRouter({ index: CrearCuenta });
    expect(screen.queryByText('Probar sin cuenta')).toBeNull();
    expect(screen.queryByText('Continuar con correo')).toBeNull();
    expect(screen.getByText('Ahora no')).toBeTruthy();
    await fireEvent.press(screen.getByText('Crear cuenta con correo'));
    await fireEvent.changeText(screen.getByPlaceholderText('¿Cómo te llamas?'), 'Ana');
    await fireEvent.changeText(screen.getByPlaceholderText('tucorreo@ejemplo.com'), 'ana@x.co');
    await fireEvent.changeText(screen.getByPlaceholderText('Mínimo 6 caracteres'), 'secreta1');
    await fireEvent.press(screen.getByText('Crear cuenta'));
    await waitFor(() => expect(mockLink).toHaveBeenCalledTimes(1));
    expect(mockTrack.guestUpgraded).toHaveBeenCalledWith('password');
  });
});
