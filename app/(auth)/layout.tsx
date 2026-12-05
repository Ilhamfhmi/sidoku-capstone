import AppShell from "@/components/AppShell";
import ChatBot from '@/components/ChatBot'

export default function AuthLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (<AppShell>{children}<ChatBot /></AppShell>);
}