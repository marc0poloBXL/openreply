export default function ShopSuccessPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f5f0e8] px-5 py-12 text-[#2c2a26]">
      <div className="w-full max-w-md rounded-xl bg-white p-8 text-center shadow-sm">
        <div className="mb-3 text-4xl">🌿</div>
        <h1 className="font-serif text-2xl font-bold">Thank you</h1>
        <p className="mt-3 text-sm leading-relaxed text-[#6b6156]">
          Your payment is confirmed. We've emailed your download link to the address you
          provided. The link is personal and expires in 7 days.
        </p>
        <p className="mt-4 text-xs text-[#8a8176]">
          If you don't see it, check your spam folder or reply to the email.
        </p>
        <a
          href="/shop"
          className="mt-6 inline-block rounded-lg bg-[#b8860b] px-5 py-2 text-sm font-semibold text-white"
        >
          Back to the shop
        </a>
      </div>
    </div>
  );
}
