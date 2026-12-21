"""Rebuild the annual snapshots from public fund disclosures and Treasury quotes."""

import csv
import json
import re
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path


OUT = Path(__file__).resolve().parents[1] / "data"
YEARS = (2023, 2024, 2025)
FUNDS = (
    "518880", "510300", "513500", "513100", "510500",
    "510050", "159915", "588000", "512100", "510880", "512480", "512880", "512690",
    "159920", "513180", "510900", "513330", "513060", "513120",
    "513290", "161128", "513050", "513030",
    "159980", "159985", "159981", "161226", "501018",
    "511010", "511260", "511380",
)


def download(url):
    return subprocess.check_output(
        ["curl", "--fail", "--silent", "--show-error", "--location",
         "--retry", "2", "--max-time", "35", url]
    ).decode("utf-8-sig")


def fund(code):
    # Parse JSON only; never execute the surrounding vendor script.
    text = download(f"https://fund.eastmoney.com/pingzhongdata/{code}.js")
    if f'var fS_code = "{code}"' not in text:
        raise ValueError(f"Unexpected fund: {code}")
    navs = json.loads(re.search(r"Data_netWorthTrend\s*=\s*(\[.*?\]);", text)[1])
    out = {}
    for row in navs:
        day = datetime.fromtimestamp(row["x"] / 1000, timezone(timedelta(hours=8)))
        if day.year not in YEARS or day.weekday() >= 5:
            continue
        date = day.date().isoformat()
        if date in out or row["y"] <= 0:
            raise ValueError((code, date))
        out[date] = [row["y"]]
        if row["unitMoney"]:
            url = (f"https://api.fund.eastmoney.com/f10/lsjz?fundCode={code}"
                   f"&pageIndex=1&pageSize=1&startDate={date}&endDate={date}")
            reply = subprocess.check_output(["curl", "-fsSL", "--retry", "2", "--max-time", "35", url,
                                             "-e", "https://fundf10.eastmoney.com/"])
            item = json.loads(reply)["Data"]["LSJZList"][0]
            if item["FSRQ"] != date or float(item["DWJZ"]) != row["y"] or "派现金" not in item["FHSP"]:
                raise ValueError((code, date, item))
            out[date].append(float(item["FHFCZ"]))
            print(code, date, item["FHSP"])
    return out


def bills(year):
    url = ("https://home.treasury.gov/resource-center/data-chart-center/interest-rates/"
           f"daily-treasury-rates.csv/{year}/all?type=daily_treasury_bill_rates"
           f"&field_tdr_date_value={year}&page&_format=csv")
    rows = csv.DictReader(download(url).splitlines())
    terms = (13, 4, 26, 52)
    data = {f"US{weeks}W": [] for weeks in terms}
    for row in rows:
        date = datetime.strptime(row["Date"], "%m/%d/%Y").date().isoformat()
        for weeks in terms:
            data[f"US{weeks}W"].append([date, float(row[f"{weeks} WEEKS BANK DISCOUNT"])])
    return {code: sorted(series) for code, series in data.items()}


if __name__ == "__main__":
    funds = {code: fund(code) for code in FUNDS}
    OUT.mkdir(exist_ok=True)
    for year in YEARS:
        data = {code: [[day, *values] for day, values in sorted(series.items())
                       if day.startswith(str(year))] for code, series in funds.items()}
        dates = [r[0] for r in data["510300"]]
        if len(dates) != (243 if year == 2025 else 242) or any(
            [r[0] for r in rows] != dates for rows in data.values()
        ):
            raise ValueError(f"Check fund calendars in {year}")
        data.update(bills(year))
        if not 245 <= len(data["US13W"]) <= 253:
            raise ValueError(f"Check Treasury calendar in {year}")
        print(year, len(dates), "NAVs per fund,", len(data["US13W"]), "quotes per bill tenor")
        blocks = [f'"{key}":[\n' + ",\n".join(json.dumps(row) for row in rows) + "\n]"
                  for key, rows in data.items()]
        (OUT / f"{year}.json").write_text("{\n" + ",\n".join(blocks) + "\n}\n")
