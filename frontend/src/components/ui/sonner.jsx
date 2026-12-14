import { Toaster as Sonner, toast } from "sonner"
import { useTheme } from "@/context/ThemeContext"

/**
 * Notifications de la refonte (spec section 1) : centrées en bas, matière
 * translucide, retirables d'un glissement vers le bas, bouton « Annuler »
 * via lib/notify.js.
 */
const Toaster = ({
  ...props
}) => {
  const { theme } = useTheme()

  return (
    <Sonner
      theme={theme}
      position="bottom-center"
      swipeDirections={["bottom"]}
      offset={24}
      mobileOffset={16}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:material-panel group-[.toaster]:!rounded-2xl group-[.toaster]:!border-0 group-[.toaster]:!text-ui-label group-[.toaster]:!px-4 group-[.toaster]:!py-3 group-[.toaster]:!min-h-11",
          title: "group-[.toast]:type-callout group-[.toast]:!font-semibold",
          description: "group-[.toast]:type-footnote group-[.toast]:!text-ui-label-2",
          actionButton:
            "group-[.toast]:!bg-transparent group-[.toast]:!text-brand-600 dark:group-[.toast]:!text-brand-400 group-[.toast]:!font-semibold group-[.toast]:!text-[0.9375rem] group-[.toast]:!h-11 group-[.toast]:!px-3",
          cancelButton:
            "group-[.toast]:!bg-ui-fill/15 group-[.toast]:!text-ui-label-2",
          error: "group-[.toaster]:!text-ui-destructive",
        },
      }}
      {...props} />
  );
}

export { Toaster, toast }
