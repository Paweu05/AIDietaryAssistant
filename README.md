# Asystent Diety AI (React Native + Expo + Gemini)

Prywatna, lokalna aplikacja mobilna (Android & iOS) do planowania i śledzenia diety, zasilana przez **Google Gemini 2.5 Flash** i w 100% oparta o lokalną bazę danych **SQLite** na telefonie (`diet_assistant.db`).

- **Zero backendu, zero chmury, zero konta użytkownika** — wszystkie dane (profil, plany, posiłki, korekty, listy zakupów) zostają lokalnie na urządzeniu.
- **Klucz API Gemini** jest przechowywany bezpiecznie w **`expo-secure-store`** (iOS Keychain / Android Keystore).
- **100% interfejsu i odpowiedzi AI w języku polskim.**

---

## Najważniejsze funkcje

1. **Kreator profilu i kalkulator BMR/TDEE/Makro** (`Katch-McArdle` gdy podany jest `% BF` lub `Mifflin-St Jeor`).
   - Redukcja (`strictProteinMode = true`): wysoki priorytet białka (`2.0–2.4 g/kg`), tłuszcze min. `0.75 g/kg`.
   - Masa (`strictProteinMode = false`): umiarkowane białko (`1.6–1.8 g/kg`), większa pula węglowodanów i tłuszczów.
2. **Generator planów AI (`Plan`)**: plany na 1, 3 lub 7 dni uwzględniające alergie, produkty wykluczone, ulubione produkty, budżet, czas gotowania i **wyłącznie wybrany sprzęt kuchenny**.
   - 1-kliknięciem: **Zjedzone**, **Zamień (AI)** oraz pełny **Przepis** z krokami i gramaturą.
3. **Dziennik i logowanie multimodalne (`Dziś`)**:
   - Odznaczanie posiłków z planu jednym kliknięciem.
   - Wpis tekstem naturalnym (np. *„2 jajka na miękko, bułka grahamka i 10 g masła”*).
   - Analiza zdjęcia posiłku przez **Gemini Vision** (aparat lub galeria, kompresja do max 1024 px, JPEG 0.75).
4. **Silnik adaptacyjny po posiłku spoza planu**:
   - Opcja 1: AI przelicza wyłącznie pozostałe niezjedzone posiłki dzisiaj (z ochroną białka na redukcji).
   - Opcja 2: Rozłożenie nadwyżki lub deficytu na `1, 2, 3, 5, 7` (lub własną liczbę) kolejnych dni z kontrolą bezpiecznego minimum kcal (`BMR` / `1200–1500 kcal`).
   - Opcja 3: Zostawienie planu bez zmian.
5. **Inteligentna lista zakupów (`Zakupy`)**: łączenie powtarzających się składników i grupowanie według polskich działów sklepowych z lokalnym trybem offline (fallback).

---

## 1. Szybki start przez Expo Go

1. Zainstaluj zależności:
   ```bash
   npm install
   ```
2. (Opcjonalnie) dla szybkiego testu lokalnego możesz utworzyć plik `.env`:
   ```env
   EXPO_PUBLIC_GEMINI_API_KEY=TWOJ_KLUCZ_Z_GOOGLE_AI_STUDIO
   ```
   Alternatywnie wpiszesz klucz bezpośrednio w aplikacji (krok 1 kreatora lub zakładka **Profil → Klucz API Gemini**) — klucz zostanie zapisany bezpiecznie przez `expo-secure-store`.
3. Uruchom serwer developerski Expo:
   ```bash
   npx expo start
   ```
4. Zeskanuj kod QR w aplikacji **Expo Go** (Android lub iOS).

---

## 2. Darmowy plik instalacyjny Android (`.apk`) przez EAS Build

Projekt zawiera już gotowy plik `eas.json` z profilem `preview` skonfigurowanym na budowanie standalone `.apk`.

1. Zaloguj się do darmowego konta Expo:
   ```bash
   npx eas-cli login
   ```
2. Uruchom budowanie pliku `.apk` w chmurze:
   ```bash
   npx eas-cli build -p android --profile preview
   ```
3. Po zakończeniu otrzymasz link i kod QR do pobrania oraz instalacji pliku `.apk` bezpośrednio na swoim telefonie z Androidem.

---

## 3. Uruchamianie prywatnie na iOS

- **Najszybciej:** zainstaluj **Expo Go** z App Store, uruchom `npx expo start` i zeskanuj kod QR.
- **Standalone na własnym iPhonie (macOS + Xcode):**
  ```bash
  npx expo prebuild
  npx expo run:ios --device
  ```
- **TestFlight / EAS Build** (wymaga konta Apple Developer):
  ```bash
  npx eas-cli build -p ios --profile preview
  ```

---

## Uzyskanie darmowego klucza Gemini API

1. Wejdź na [Google AI Studio](https://aistudio.google.com/apikey).
2. Zaloguj się kontem Google i kliknij **Create API key**.
3. Wklej wygenerowany klucz w aplikacji w zakładce **Profil → Klucz API Gemini** i kliknij **Testuj połączenie**.

---

## Struktura projektu

- `app/` — ekrany i nawigacja Expo Router (`Dziś`, `Plan`, `Zakupy`, `Profil`, `onboarding`, `recipe/[mealId]`).
- `src/db/` — lokalna baza danych `expo-sqlite` i typowane repozytoria.
- `src/services/gemini.ts` — klient REST Gemini 2.5 Flash zgodny z Hermes (strukturalny JSON + Vision).
- `src/services/apiKeyStorage.ts` — bezpieczne przechowywanie klucza w `expo-secure-store`.
- `src/utils/nutrition.ts` — deterministyczny silnik BMR/TDEE/Makro oraz logika rozkładania korekt.
- `src/theme/theme.ts` — system tokenów dla trybu jasnego i ciemnego.
