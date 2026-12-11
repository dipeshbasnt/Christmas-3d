Payment details shown on the card maker's payment panel.

1. Put your business QR image(s) in this folder, for example fonepay.png or esewa.png
   (PNG, JPG, WEBP or SVG; letters, numbers, dots and dashes in the file name).
2. Fill in business.json:
   "company":  your registered company name
   "reg":      your company registration number
   "pan":      your PAN number
   "whatsapp": your WhatsApp number with country code, digits only (for example 9779800000000)
   "fonepay":  the text inside your printed Fonepay QR (starts with 000201). With it, every order
               gets its own QR with the amount and order code already filled in. Decode your QR
               once (any QR reader app shows the text) and paste it here.
   "qr":       [ { "label": "Fonepay", "src": "/assets/pay/fonepay.png" } ]
               Optional image QRs, used only when "fonepay" is empty.
   Add one entry per QR image; with more than one, customers can switch between them.
Anything left empty is simply not shown.
