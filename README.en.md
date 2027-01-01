# PassportSafe

[Français](README.md) | **English**

**The cheapest flight is not always the right one for your passport.**

**Online, in English and in French: [passportsafe.onrender.com](https://passportsafe.onrender.com/?lang=en)**
*(free hosting: the first load can take 30 to 50 seconds if the site was asleep)*

PassportSafe checks a flight itinerary against the traveller's nationality: airport transit visa at each layover, going through immigration, change of airport, layover too long, entry at the destination. It then follows the price every day, counting only the flights possible with that passport, predicts whether to **buy now or wait**, sends **Telegram alerts** and works out the total trip budget.

![Checking a Google Flights link](docs/analyse-lien.png)

*Screenshot of the French version.*

## The problem

Comparison sites rank flights by price and duration, without looking at the passport. For an African traveller, an Istanbul → Antananarivo flight through Athens at 39,000 TRY can look like the best choice, although a layover in the Schengen area may require an **airport transit visa (ATV)**, even without leaving the airport. France and the Netherlands, for example, require it for Senegalese passports.

## Features

| Tool | What it does |
|---|---|
| **Check a link** | Paste a Google Flights link: the `tfs` parameter (Protocol Buffers in base64) is decoded to find flights, layovers and airlines, then each layover is checked. |
| **Search flights** | Real Google Flights results (through SerpApi), sorted by price, with a verdict stamp on each offer and a filter to hide flights that need a transit visa. |
| **Follow a price** | Daily reading of a trip, lowest price **among the flights possible with your passport**, history chart, buy / wait / keep watching advice, target price, Telegram alerts. |
| **Enter an itinerary** | Manual entry with local times: real layover length worked out with time zones, separate tickets, return. |
| **Budget** | Flight, visa, cost on the ground and margin, converted to the currency of your choice (ECB rates, CFA franc at fixed parity), with the amount to save each month. |

The profile (passport, country of residence, visas and permits held) counts everywhere: a US visa or an EU residence permit, for example, exempts you from the Schengen ATV.

## How the engine decides

Each layover produces checks with a graded status; the most serious one becomes the verdict (the "stamp"):

`ok` < `info` < `action` (e-visa or ETA to request) < `check` (to check) < `likely` (probably required) < `required` (visa required) < `blocked`

The rules live in [`backend/app/rules/transit_rules.json`](backend/app/rules/transit_rules.json), with the source, the date, a confidence level and a `complete` flag for each list. When a national list is not complete in the data, the app **does not claim** the transit is safe: it says "To check".

## Following prices, and "buy or wait"

At each reading, every flight found goes through the rules engine: the followed price is the lowest **among flights without a transit visa** for the traveller's passport.

**The model** answers one question: *will the price drop by at least 5% in the next 7 days?*

- Data: real price series by route and departure date (history given by Google Flights, plus daily readings).
- Features, worked out from the past only: days before departure, price against the observed minimum and median, 7 and 14-day trend, volatility, month and weekday of departure.
- Model: `HistGradientBoostingClassifier`, evaluated on a **time split** and compared with a naive baseline. The metrics are available at `/api/model`.
- Weekly retraining. Below 150 examples, **transparent rules** take over, and the interface says which method was used.

**The free quota is protected**: searches are cached for 6 hours, a monthly cap blocks further calls, and the number of active watches is limited.

## Two languages

- Each text is written in French and in English side by side, in the code that uses it (`t("français", "English")`), on the site as on the server. The API answers in English with `?langue=en`.
- Rules are written only once: in English, only their texts are replaced (`rules/en.json`). Tests check that both languages give the same verdicts.
- A watch keeps the language it was created in: its Telegram alerts are sent in that language.

## Data

| Data | Source | Licence |
|---|---|---|
| Entry requirements by passport (199 × 199) | [Passport Index dataset](https://github.com/ilyankou/passport-index-dataset) | MIT |
| Airports | [mwgg/Airports](https://github.com/mwgg/Airports) | MIT |
| Airlines | [OpenFlights](https://github.com/jpatokal/openflights) | ODbL |
| Country names | [stefangabos/world_countries](https://github.com/stefangabos/world_countries) (French), [mledoze/countries](https://github.com/mledoze/countries) (English) | MIT, ODbL |
| ATV lists | France-Visas, Auswärtiges Amt, NetherlandsWorldwide, Spanish government, European Commission, UK Home Office | Public sources |
| Exchange rates | [Frankfurter](https://www.frankfurter.app) (European Central Bank) | Free |

## Run it locally

```bash
# API
cd backend
pip install -r requirements-dev.txt
uvicorn app.main:app --reload            # http://localhost:8000/docs

# Interface (another terminal)
cd frontend
npm install
npm run dev                              # http://localhost:5173
```

Without a key, the app runs in demo mode (Istanbul → Antananarivo offers noted on Google Flights). The environment variables for real prices, price watches and alerts are listed in [`.env.example`](.env.example).

## Tests

```bash
cd backend && pytest -q && ruff check .
```

The 85 tests cover real cases: Ethiopian through Addis Ababa, Aegean and Ethiopian through Athens, transit in Paris and Amsterdam with a Senegalese passport, a German airport without a transit area, separate tickets in Dubai, exemption thanks to a US visa, decoding a real Google Flights link, and the same verdicts in both languages.

## Known limits

- Visa rules change: the data shows its date and each check cites its source. Before buying, confirm with the airline (Timatic) or the embassy.
- National ATV lists covered: France, Germany, Netherlands, Spain (official; Spanish consulates disagree on some countries, including Senegal, shown as "probably required"); Belgium, Luxembourg (partial); Greece (secondary source). Other Schengen countries come out as "To check" for nationalities that need a visa.
- Google Flights links do not contain times: layover length is checked with the live search or manual entry.
- The prediction model needs data: it improves as watches collect readings.
