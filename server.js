// Render Web Service: เติมแต้มด้วยซอง TrueMoney
// ตัวแปรที่ต้องตั้งใน Render > Environment: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
const express = require("express");
const cors = require("cors");
const { createClient } = require("@supabase/supabase-js");

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const app = express();
app.use(cors());
app.use(express.json());

app.get("/", (_req, res) => res.send("ok")); // ใช้ปลุกเซิร์ฟเวอร์ / เช็กว่าทำงานอยู่

app.post("/topup-truemoney", async (req, res) => {
  const out = (o) => res.json(o);
  try {
    const token = (req.headers.authorization || "").replace("Bearer ", "");
    const { data: au } = await db.auth.getUser(token);
    if (!au || !au.user) return out({ ok: false, message: "กรุณาเข้าสู่ระบบใหม่" });

    const link = String((req.body && req.body.link) || "");
    const m = link.match(/[?&]v=([0-9A-Za-z]+)/) || link.trim().match(/^([0-9A-Za-z]{18,40})$/);
    const code = m && m[1];
    if (!code) return out({ ok: false, message: "ลิงก์ซองไม่ถูกต้อง" });

    const { data: st } = await db.from("rental_settings").select("value").eq("key", "truemoney_phone").maybeSingle();
    const phone = ((st && st.value) || "").replace(/\D/g, "");
    if (phone.length !== 10) return out({ ok: false, message: "ร้านยังไม่ได้ตั้งเบอร์รับซอง" });

    const r = await fetch(`https://gift.truemoney.com/campaign/vouchers/${code}/redeem`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36",
      },
      body: JSON.stringify({ mobile: phone, voucher_hash: code }),
    });
    const j = await r.json().catch(() => ({}));
    console.log("truemoney", r.status, JSON.stringify(j && j.status));
    if (!j || !j.status || j.status.code !== "SUCCESS")
      return out({ ok: false, message: "เติมไม่สำเร็จ: " + ((j && j.status && (j.status.message || j.status.code)) || "ซองใช้ไม่ได้") });

    const d = j.data || {};
    const baht = Math.floor(Number((d.my_ticket && d.my_ticket.amount_baht) || (d.voucher && d.voucher.amount_baht) || 0));
    if (baht < 1) return out({ ok: false, message: "อ่านยอดซองไม่ได้ ติดต่อแอดมิน" });

    await db.rpc("credit_points", { p_user: au.user.id, p_amount: baht, p_ref: "tm:" + code, p_kind: "truemoney", p_note: "" });
    return out({ ok: true, points: baht, message: `เติมสำเร็จ +${baht} แต้ม` });
  } catch (e) {
    console.error(e);
    return out({ ok: false, message: "เชื่อมต่อ TrueMoney ไม่ได้ ลองใหม่" });
  }
});

app.listen(process.env.PORT || 3000, () => console.log("up"));
      
