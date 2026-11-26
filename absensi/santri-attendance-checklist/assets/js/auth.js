import { supabase } from "./supabase.js";

const form = document.querySelector("#authForm");
const loginTab = document.querySelector("#loginTab");
const registerTab = document.querySelector("#registerTab");
const title = document.querySelector("#formTitle");
const subtitle = document.querySelector("#formSubtitle");
const nameInput = document.querySelector("#fullName");
const nameLabel = document.querySelector("#nameLabel");
const emailInput = document.querySelector("#email");
const passwordInput = document.querySelector("#password");
const submitButton = document.querySelector("#submitButton");
const message = document.querySelector("#formMessage");

let mode = window.authMode || "login";

function setMode(nextMode) {
  mode = nextMode;
  const registering = mode === "register";
  loginTab.classList.toggle("active", !registering);
  registerTab.classList.toggle("active", registering);
  nameInput.classList.toggle("hidden", !registering);
  nameLabel.classList.toggle("hidden", !registering);
  nameInput.required = registering;
  title.textContent = registering ? "Daftar admin" : "Selamat datang kembali";
  subtitle.textContent = registering
    ? "Buat akun. Akses admin menunggu persetujuan admin utama."
    : "Masuk menggunakan akun administrator.";
  submitButton.textContent = registering ? "Daftar akun" : "Masuk";
  message.textContent = "";
}
document.addEventListener("auth-mode-change", (event) => setMode(event.detail));
setMode(mode);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "";
  submitButton.disabled = true;
  submitButton.textContent = "Memproses...";

  try {
    const email = emailInput.value.trim();
    const password = passwordInput.value;
    if (mode === "register") {
      const fullName = nameInput.value.trim();
      if (!fullName) throw new Error("Nama lengkap wajib diisi.");

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName } }
      });
      if (error) throw error;

      // Profil dan role harus dibuat oleh trigger database yang aman.
      // Jangan pernah mengirim role=admin dari browser.
      message.textContent = data.session
        ? "Pendaftaran diterima. Akun menunggu persetujuan admin utama."
        : "Pendaftaran berhasil. Periksa email untuk verifikasi. Setelah itu akun menunggu persetujuan admin utama.";
    } else {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role, approval_status")
        .eq("id", data.user.id)
        .single();

      if (profileError) throw new Error("Profil belum tersedia. Hubungi admin utama.");
      if (profile.approval_status !== "approved" || !["admin", "super_admin"].includes(profile.role)) {
        await supabase.auth.signOut();
        throw new Error("Akun belum disetujui sebagai admin.");
      }
      window.location.href = "admin/dashboard.html";
    }
  } catch (error) {
    message.textContent = error.message || "Terjadi kesalahan. Silakan coba lagi.";
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = mode === "register" ? "Daftar akun" : "Masuk";
  }
});
