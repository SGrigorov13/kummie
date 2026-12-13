import { ArchivoBlack_400Regular } from "@expo-google-fonts/archivo-black";
import { CascadiaCode_400Regular, CascadiaCode_700Bold } from "@expo-google-fonts/cascadia-code";
import { Geologica_900Black } from "@expo-google-fonts/geologica";
import { Manrope_400Regular, Manrope_500Medium, Manrope_700Bold } from "@expo-google-fonts/manrope";
import {
  SpaceGrotesk_400Regular,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_700Bold,
} from "@expo-google-fonts/space-grotesk";
import { SpaceMono_400Regular, SpaceMono_700Bold } from "@expo-google-fonts/space-mono";
import { useFonts } from "expo-font";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { useColorScheme } from "react-native";
import { useLocale } from "@/components/locale";
import { FONT_FAMILIES, fontsFor, palette } from "@/theme";

export { ErrorBoundary } from "expo-router";

export const unstable_settings = {
  anchor: "(tabs)",
};

SplashScreen.preventAutoHideAsync();

const { latin, cyrillic } = FONT_FAMILIES;

/** Brand fonts for Latin, Cyrillic companions with the Bulgarian letter forms (D-109). All SIL OFL. */
const FONT_MAP = {
  [latin.display]: ArchivoBlack_400Regular,
  [latin.text]: SpaceGrotesk_400Regular,
  [latin.textMedium]: SpaceGrotesk_500Medium,
  [latin.textBold]: SpaceGrotesk_700Bold,
  [latin.mono]: SpaceMono_400Regular,
  [latin.monoBold]: SpaceMono_700Bold,
  [cyrillic.display]: Geologica_900Black,
  [cyrillic.text]: Manrope_400Regular,
  [cyrillic.textMedium]: Manrope_500Medium,
  [cyrillic.textBold]: Manrope_700Bold,
  [cyrillic.mono]: CascadiaCode_400Regular,
  [cyrillic.monoBold]: CascadiaCode_700Bold,
};

export default function RootLayout() {
  const [loaded, error] = useFonts(FONT_MAP);

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync();
  }, [loaded]);

  if (!loaded) return null;
  return <RootNavigator />;
}

function RootNavigator() {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette(scheme);
  const fonts = fontsFor(useLocale());
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.tabActive,
      background: colors.background,
      card: colors.tabBar,
      text: colors.text,
      border: colors.border,
    },
  };
  return (
    <ThemeProvider value={theme}>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.header },
          headerTintColor: colors.headerText,
          headerTitleStyle: { fontFamily: fonts.textBold },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="product/[id]" />
      </Stack>
    </ThemeProvider>
  );
}
