import { LoginForm } from './form';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return <LoginForm desactivado={error === 'desactivado'} />;
}
