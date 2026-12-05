import { NextRequest, NextResponse } from "next/server";
import { rateLimit, getClientIp } from "@/lib/rateLimit";
import { adminAuth, adminDb } from "@/lib/firebase/admin";

const ADMIN_EMAIL = "admin@promoh.com";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    // Allow up to 5 password attempts per 15 minutes per IP to block brute-forcing
    const limit = rateLimit(`admin-verify-${ip}`, 5, 15 * 60 * 1000);

    if (!limit.success) {
      const waitMinutes = Math.ceil((limit.reset - Date.now()) / (60 * 1000));
      return NextResponse.json(
        {
          error: `Too many failed attempts. Security cooldown active. Please try again in ${waitMinutes} minute(s).`,
        },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const password = typeof body?.password === "string" ? body.password : "";
    const adminPassword = process.env.ADMIN_PASSWORD?.trim();

    if (!adminPassword) {
      console.error("ADMIN_PASSWORD env variable is not set.");
      return NextResponse.json(
        { error: "Server configuration error: ADMIN_PASSWORD is not set on this deployment." },
        { status: 500 }
      );
    }

    if (password === adminPassword) {
      let customToken: string | null = null;

      if (adminAuth) {
        try {
          let adminUser;
          try {
            adminUser = await adminAuth.getUserByEmail(ADMIN_EMAIL);
          } catch (lookupErr: any) {
            if (lookupErr?.code === "auth/user-not-found") {
              adminUser = await adminAuth.createUser({
                email: ADMIN_EMAIL,
                password: adminPassword,
                displayName: "System Administrator",
                emailVerified: true,
              });
            } else {
              throw lookupErr;
            }
          }

          if (adminUser) {
            customToken = await adminAuth.createCustomToken(adminUser.uid, {
              role: "admin",
            });

            if (adminDb) {
              await adminDb
                .collection("users")
                .doc(adminUser.uid)
                .set(
                  {
                    email: ADMIN_EMAIL,
                    role: "admin",
                    displayName: "System Administrator",
                  },
                  { merge: true }
                )
                .catch(() => {});
            }
          }
        } catch (tokenErr) {
          console.warn("Admin custom token fallback to client password auth:", tokenErr);
        }
      }

      const response = NextResponse.json(
        { success: true, customToken },
        { status: 200 }
      );
      const isHttps =
        req.nextUrl.protocol === "https:" ||
        req.headers.get("x-forwarded-proto") === "https";
      response.cookies.set("admin_session", "authenticated", {
        path: "/",
        maxAge: 28800,
        sameSite: "lax",
        secure: isHttps,
      });
      return response;
    }

    return NextResponse.json(
      {
        error: `Incorrect master password. ${limit.remaining} attempt(s) remaining before temporary lockout.`,
      },
      { status: 401 }
    );
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
}
