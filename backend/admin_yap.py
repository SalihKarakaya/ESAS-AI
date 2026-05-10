import sqlite3

# Kendi e-posta adresini buraya yaz:
kullanici_maili = "salihkarakaya.2000@gmail.com" 

with sqlite3.connect("veri/esas.db") as conn:
    cursor = conn.cursor()
    cursor.execute("UPDATE users SET role = 'admin' WHERE email = ?", (kullanici_maili,))
    conn.commit()
    print("İşlem tamam! Artık adminsiniz.")