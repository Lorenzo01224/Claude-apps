"""File di prova INVENTATI, nel formato delle banche."""

import csv
from datetime import datetime

import openpyxl

TR_HEADER = (
    "datetime,date,account_type,category,type,asset_class,name,symbol,shares,price,amount,fee,"
    "tax,currency,original_amount,original_currency,fx_rate,description,transaction_id,"
    "counterparty_name,counterparty_iban,payment_reference,mcc_code"
).split(",")


def fineco_file(path, rows, final_balance="1000,00"):
    """rows: (giorno 'AAAA-MM-GG', importo, operazione, categoria banca, stato)."""
    workbook = openpyxl.Workbook()
    sheet = workbook.active
    sheet.append(["Conto Corrente: 000"])
    sheet.append([f"Saldo Finale: {final_balance}"])
    sheet.append([])
    sheet.append(["Data_Operazione", "Data_Valuta", "Entrate", "Uscite", "Descrizione",
                  "Descrizione_Completa", "Stato", "Moneymap"])
    for day, amount, operation, bank_category, status in rows:
        when = datetime.fromisoformat(day)
        sheet.append([when, when, amount if amount > 0 else None, amount if amount < 0 else None,
                      operation, "testo di prova", status, bank_category])
    workbook.save(path)
    return path


def trade_republic_file(path, rows):
    """rows: dizionari con i soli campi che interessano."""
    with open(path, "w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, TR_HEADER, quoting=csv.QUOTE_ALL, restval="")
        writer.writeheader()
        for number, row in enumerate(rows, start=1):
            writer.writerow({"currency": "EUR", "transaction_id": f"prova-{number}", **row})
    return path
