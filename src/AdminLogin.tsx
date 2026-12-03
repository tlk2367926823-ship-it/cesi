import { ArrowLeft, KeyRound, LockKeyhole, LogIn, Mail, Send, ShieldCheck } from "lucide-react";
import type { FormEvent } from "react";
import { useRef, useState } from "react";
import { isSupabaseAuthConfigured, supabase } from "./supabaseClient";

type AdminLoginProps = {
  onLogin: () => void;
};

export function AdminLogin({ onLogin }: AdminLoginProps) {
  const [mode, setMode] = useState<"login" | "recovery">(() =>
    new URLSearchParams(window.location.search).get("reset") === "1" ? "recovery" : "login",
  );
  const [email, setEmail] = useState(() => {
    try { return window.localStorage.getItem("taotian-admin-email") || ""; } catch { return ""; }
  });
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const loginLock = useRef(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loginLock.current) return;
    setMessage("");

    if (!isSupabaseAuthConfigured || !supabase) {
      setMessage("还没有配置 Supabase 登录参数，请先添加 VITE_SUPABASE_URL 和 VITE_SUPABASE_ANON_KEY。");
      return;
    }

    loginLock.current = true;
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setMessage("登录失败，请检查邮箱或密码。");
        return;
      }
      try { window.localStorage.setItem("taotian-admin-email", email.trim()); } catch { /* Remembering an email is optional. */ }
      onLogin();
    } catch {
      setMessage("登录服务暂时无法连接，请检查网络后重试。");
    } finally {
      loginLock.current = false;
      setLoading(false);
    }
  }

  async function handleRecovery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loginLock.current) return;
    setMessage("");

    if (!isSupabaseAuthConfigured || !supabase) {
      setMessage("还没有配置 Supabase 登录参数，请联系管理员检查部署配置。");
      return;
    }

    const normalizedEmail = email.trim();
    if (!normalizedEmail) {
      setMessage("请先填写需要重置密码的邮箱。");
      return;
    }

    loginLock.current = true;
    setLoading(true);
    try {
      const redirectUrl = new URL(window.location.href);
      redirectUrl.search = "";
      redirectUrl.hash = "";
      redirectUrl.searchParams.set("admin", "1");
      redirectUrl.searchParams.set("reset", "1");
      const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo: redirectUrl.toString(),
      });
      if (error) {
        setMessage("恢复邮件发送失败，请稍后重试或联系管理员。");
        return;
      }
      try { window.localStorage.setItem("taotian-admin-email", normalizedEmail); } catch { /* Remembering an email is optional. */ }
      setMessage("密码恢复邮件已发送，请在 60 分钟内打开邮件中的链接。");
    } catch {
      setMessage("登录服务暂时无法连接，请检查网络后重试。");
    } finally {
      loginLock.current = false;
      setLoading(false);
    }
  }

  return (
    <main className="admin-shell admin-login-shell">
      <section className="admin-login-card">
        <div className="admin-login-icon">
          <ShieldCheck size={34} />
        </div>
        <span className="admin-login-kicker">{mode === "login" ? "商家后台" : "账号安全"}</span>
        <h1>{mode === "login" ? "滔田 AI 商家后台" : "找回后台密码"}</h1>

        <form className="admin-login-form" onSubmit={mode === "login" ? handleSubmit : handleRecovery}>
          <label>
            <span>邮箱</span>
            <div>
              <Mail size={18} />
              <input value={email} onChange={(event) => setEmail(event.target.value)} placeholder="请输入商家邮箱" type="email" autoComplete="username" required disabled={loading} />
            </div>
          </label>
          {mode === "login" && (
            <label>
              <span>密码</span>
              <div>
                <LockKeyhole size={18} />
                <input value={password} onChange={(event) => setPassword(event.target.value)} placeholder="请输入密码" type="password" autoComplete="current-password" required disabled={loading} />
              </div>
            </label>
          )}

          {mode === "recovery" && <p className="admin-login-note">系统会向该邮箱发送安全链接。打开链接后，可在新页面设置密码。</p>}

          {message && <div className="admin-login-message">{message}</div>}

          <button type="submit" disabled={loading}>
            {mode === "login" ? <LogIn size={18} /> : <Send size={18} />}
            {loading ? (mode === "login" ? "登录中..." : "发送中...") : (mode === "login" ? "登录后台" : "发送恢复邮件")}
          </button>

          <button
            className="admin-login-link"
            type="button"
            disabled={loading}
            onClick={() => {
              setMessage("");
              setMode((current) => current === "login" ? "recovery" : "login");
            }}
          >
            {mode === "login" ? <><KeyRound size={16} />忘记密码</> : <><ArrowLeft size={16} />返回密码登录</>}
          </button>
        </form>
      </section>
    </main>
  );
}

export function AdminPasswordReset() {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const resetLock = useRef(false);

  async function handleReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (resetLock.current) return;
    setMessage("");

    if (password.length < 8) {
      setMessage("新密码至少需要 8 位。");
      return;
    }
    if (password !== confirmation) {
      setMessage("两次输入的密码不一致。");
      return;
    }
    if (!supabase) {
      setMessage("登录服务尚未配置，请联系管理员。");
      return;
    }

    resetLock.current = true;
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setMessage("密码修改失败，恢复链接可能已经过期，请重新发送邮件。");
        return;
      }
      setMessage("密码修改成功，正在返回登录页面...");
      await supabase.auth.signOut();
      const loginUrl = new URL(window.location.href);
      loginUrl.search = "";
      loginUrl.hash = "";
      loginUrl.searchParams.set("admin", "1");
      window.location.replace(loginUrl.toString());
    } catch {
      setMessage("密码修改服务暂时无法连接，请稍后重试。");
    } finally {
      resetLock.current = false;
      setLoading(false);
    }
  }

  return (
    <main className="admin-shell admin-login-shell">
      <section className="admin-login-card">
        <div className="admin-login-icon"><KeyRound size={34} /></div>
        <span className="admin-login-kicker">账号安全</span>
        <h1>设置新密码</h1>
        <p className="admin-login-note">请设置一个未在其他网站使用的新密码。</p>

        <form className="admin-login-form" onSubmit={handleReset}>
          <label>
            <span>新密码</span>
            <div>
              <LockKeyhole size={18} />
              <input value={password} onChange={(event) => setPassword(event.target.value)} placeholder="至少 8 位" type="password" autoComplete="new-password" required disabled={loading} />
            </div>
          </label>
          <label>
            <span>再次输入新密码</span>
            <div>
              <LockKeyhole size={18} />
              <input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="再次输入新密码" type="password" autoComplete="new-password" required disabled={loading} />
            </div>
          </label>
          {message && <div className="admin-login-message">{message}</div>}
          <button type="submit" disabled={loading}>
            <KeyRound size={18} />
            {loading ? "修改中..." : "确认修改密码"}
          </button>
        </form>
      </section>
    </main>
  );
}
