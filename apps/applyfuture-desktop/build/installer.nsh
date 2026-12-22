; Removing the program also removes its applyfuture:// links.
!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\applyfuture"
!macroend
