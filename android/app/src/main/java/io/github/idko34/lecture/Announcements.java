package io.github.idko34.lecture;

import java.text.Normalizer;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Lit les livres annoncés par deux sites de la BnF et y reconnaît les nouveaux tomes d'une série. Sans réseau ni Android. */
final class Announcements {
    /** Un livre annoncé. `date` : sa sortie, ou null ; `seen` : quand le catalogue l'a reçu, à défaut de date. */
    static final class Item {
        final String title;
        final Set<String> people;
        final LocalDate date, seen;
        Item(String title, String people, LocalDate date, LocalDate seen) {
            this.title = title; this.people = words(people); this.date = date; this.seen = seen;
        }
    }
    /** `after` : mon dernier tome ; `known` : le dernier que les catalogues connaissent, ou 0. Les noms passent par `norm`. */
    static final class Series {
        final List<String> names = new ArrayList<>();
        final Set<String> people;
        final int after, known;
        Series(Collection<String> names, String people, int after, int known) {
            for (String n : names) if (!norm(n).isEmpty()) this.names.add(bare(norm(n)));
            this.people = words(people); this.after = after; this.known = known;
        }
    }

    static final int RECENT = 60; // jours pendant lesquels un tome sorti compte encore comme nouveau
    private static final List<String> ROMAN = Arrays.asList("i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii");
    private static final Pattern VOLUME = Pattern.compile("(?:(?:nouvelle )?edition(?: originale| standard| simple| collector| limitee)? |manga )?(?:(?:tome|tomes|vol|volume|livre|t) ?)?0*(\\d{1,3})(?: (.*))?");
    private static final Pattern ROMAN_VOLUME = Pattern.compile("(?:tome|volume|livre) ([ivx]+)(?: .*)?");
    private static final Pattern BUNDLE = Pattern.compile("\\b(coffret|pack|integrale?|calendrier|agenda|guide|stickers|coloriages?)\\b");

    /** Comme `norm` dans js/logic.js, plus « × » lu « x ». */
    static String norm(String s) {
        return Normalizer.normalize(s.replace("×", "x").replaceAll("[œŒ]", "oe").replaceAll("[æÆ]", "ae"), Normalizer.Form.NFD).replaceAll("[\\u0300-\\u036f]", "")
                .toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", " ").trim();
    }
    private static String bare(String name) { return name.replaceFirst("^(?:les?|la|l) (?=.)", ""); }
    private static Set<String> words(String s) {
        Set<String> out = new HashSet<>();
        for (String w : norm(s).split(" ")) if (w.length() > 2) out.add(w);
        return out;
    }

    /** Le numéro du tome si ce titre est bien un tome de la série, sinon 0. « Jujutsu Kaisen Modulo T01 » n'est pas dans « Jujutsu Kaisen ». */
    static int volume(String title, Series s) {
        String t = bare(norm(title));
        if (BUNDLE.matcher(t).find()) return 0;
        for (String name : s.names) {
            if (!t.startsWith(name + " ")) continue;
            String rest = t.substring(name.length() + 1);
            Matcher m = VOLUME.matcher(rest);
            // « 1 à 3 », « 1+2 » : plusieurs tomes d'un coup.
            if (m.matches()) return m.group(2) != null && m.group(2).matches("(?:(?:a|et) )?\\d{1,3}(?: .*)?") ? 0 : Integer.parseInt(m.group(1));
            m = ROMAN_VOLUME.matcher(rest);
            if (m.matches()) return ROMAN.indexOf(m.group(1)) + 1;
        }
        return 0;
    }
    /** « Saga » ou « Silo » peuvent nommer autre chose : il faut alors un auteur commun. Une série longue peut changer d'auteurs. */
    private static boolean samePeople(Item i, Series s) {
        boolean vague = s.names.stream().anyMatch(n -> n.length() < 7);
        return !vague || i.people.isEmpty() || s.people.isEmpty() || i.people.stream().anyMatch(s.people::contains);
    }

    /** Les nouveaux tomes de la série, par numéro. Une réédition d'un tome déjà connu n'en est pas un, sauf si c'est justement le suivant. */
    static Map<Integer, Item> pick(Series s, List<Item> items, LocalDate today) {
        Map<Integer, Item> out = new TreeMap<>();
        for (Item i : items) {
            int v = volume(i.title, s);
            LocalDate d = i.date != null ? i.date : i.seen;
            if (v <= s.after || (v < s.known && v != s.after + 1) || d == null || d.isBefore(today.minusDays(RECENT)) || !samePeople(i, s)) continue;
            Item had = out.get(v);
            // Une date annoncée vaut mieux que l'arrivée au catalogue ; entre deux éditions, la première sortie.
            if (had == null || (had.date == null && i.date != null) || (had.date != null && i.date != null && i.date.isBefore(had.date))) out.put(v, i);
        }
        return out;
    }

    private static String text(String html) {
        String s = html;
        for (Matcher m = Pattern.compile("&#(x?)([0-9a-fA-F]+);").matcher(html); m.find(); )
            s = s.replace(m.group(), new String(Character.toChars(Integer.parseInt(m.group(2), m.group(1).isEmpty() ? 10 : 16))));
        return s.replace("&quot;", "\"").replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&").trim();
    }
    private static String all(Pattern p, String s) {
        StringBuilder out = new StringBuilder();
        for (Matcher m = p.matcher(s); m.find(); ) out.append(text(m.group(1))).append(' ');
        return out.toString();
    }

    private static final Pattern TITLE = Pattern.compile("<a class=\"visuAccueil\" title=\"([^\"]*)\""), DAY = Pattern.compile("Parution.*?(\\d\\d/\\d\\d/\\d{4})", Pattern.DOTALL),
            AUTHOR = Pattern.compile("<input type=\"hidden\" id=\"[^\"]*\" name=\"[^\"]*\" value=\"([^\"]*)\"");
    /** Une page de résultats de Nouveautés Éditeurs, ou null si elle n'a plus la forme attendue. */
    static List<Item> readNews(String html) {
        String[] parts = html.split("<div class=\"annonce-item\">");
        if (parts.length == 1) return html.contains("Aucun r") ? new ArrayList<>() : null;
        List<Item> out = new ArrayList<>();
        for (int i = 1; i < parts.length; i++) {
            Matcher t = TITLE.matcher(parts[i]), d = DAY.matcher(parts[i]);
            if (t.find() && d.find()) out.add(new Item(text(t.group(1)), all(AUTHOR, parts[i]), LocalDate.parse(d.group(1), DateTimeFormatter.ofPattern("dd/MM/yyyy")), null));
        }
        return out.isEmpty() ? null : out;
    }

    private static String field(String record, String tag) {
        Matcher m = Pattern.compile("tag=\"" + tag + "\".*?</mxc:datafield>", Pattern.DOTALL).matcher(record);
        return m.find() ? m.group() : "";
    }
    private static String sub(String field, char code) {
        Matcher m = Pattern.compile("code=\"" + code + "\">([^<]*)<").matcher(field);
        return m.find() ? text(m.group(1)).replaceAll("[\\u0080-\\u009f]", "") : "";
    }
    /** Les notices du catalogue général (UNIMARC, voir js/bnf.js), ou null si la réponse n'en est pas une. */
    static List<Item> readCatalogue(String xml) {
        if (!xml.contains("numberOfRecords>")) return null;
        List<Item> out = new ArrayList<>();
        for (String r : xml.split("<mxc:record ")) {
            String name = field(r, "200"), whole = field(r, "461"), made = sub(field(r, "100"), 'a');
            if (name.isEmpty() || field(r, "010").isEmpty() || !made.matches("\\d{8}.*")) continue; // sans ISBN : un disque, un jeu
            String part = sub(name, 'h').replaceAll("^\\D+(?=\\d)", "");
            // « One Piece » + « 114 », ou la série dans le lien vers l'ensemble, ou tout dans le titre.
            String title = !sub(whole, 't').isEmpty() && !sub(whole, 'v').isEmpty() ? sub(whole, 't') + " tome " + sub(whole, 'v')
                    : part.isEmpty() ? sub(name, 'a') : sub(name, 'a') + " " + sub(name, 'e') + " tome " + part;
            LocalDate seen;
            try { seen = LocalDate.parse(made.substring(0, 8), DateTimeFormatter.BASIC_ISO_DATE); } catch (java.time.DateTimeException e) { continue; }
            StringBuilder people = new StringBuilder();
            for (String tag : new String[]{"700", "701", "702"}) people.append(sub(field(r, tag), 'a')).append(' ');
            out.add(new Item(title, people.toString(), null, seen));
        }
        return out;
    }

    private Announcements() { }
}
